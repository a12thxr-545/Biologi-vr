import * as THREE from 'three';
import { sound } from './audio.js';

const UP_VECTOR = new THREE.Vector3(0, 1, 0);

export class VRControlsManager {
  constructor(renderer, scene, camera, cameraDolly) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.cameraDolly = cameraDolly;

    this.controllers = [];
    this.raycaster = new THREE.Raycaster();
    this.tempMatrix = new THREE.Matrix4();
    this.forwardDir = new THREE.Vector3();
    this.sideDir = new THREE.Vector3();

    this.onSelectCallback = null;
    this.onOcularStickCallback = null;
    this.onSqueezeExitCallback = null;

    // Locomotion settings
    this.moveSpeed = 2.8; // m/s
    this.snapTurnAngle = Math.PI / 4; // 45 degrees
    this.canSnapTurn = true;

    // Floor Teleport Reticle (only active while squeezing Grip)
    this.initTeleportReticle();
    // 3D Floating Hover Tooltip for VR Equipment
    this.initHoverTooltip();
    this.initVRControllers();
  }

  initHoverTooltip() {
    this.tooltipCanvas = document.createElement('canvas');
    this.tooltipCanvas.width = 640;
    this.tooltipCanvas.height = 110;
    this.tooltipCtx = this.tooltipCanvas.getContext('2d');
    this.tooltipTex = new THREE.CanvasTexture(this.tooltipCanvas);
    this.lastTooltipText = '';

    const mat = new THREE.MeshBasicMaterial({
      map: this.tooltipTex,
      transparent: true,
      depthTest: false,
      side: THREE.DoubleSide
    });
    this.hoverTooltipMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.115), mat);
    this.hoverTooltipMesh.visible = false;
    this.hoverTooltipMesh.renderOrder = 999;
    this.scene.add(this.hoverTooltipMesh);
    this.cameraWorldPos = new THREE.Vector3();
  }

  updateHoverTooltip(text, worldHitPoint) {
    if (!text) {
      this.hoverTooltipMesh.visible = false;
      return;
    }

    if (this.lastTooltipText !== text) {
      this.lastTooltipText = text;
      const ctx = this.tooltipCtx;
      const w = this.tooltipCanvas.width;
      const h = this.tooltipCanvas.height;

      ctx.clearRect(0, 0, w, h);

      // Pill background
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(8, 8, w - 16, h - 16, 20);
        ctx.fill();
        ctx.strokeStyle = '#00ffcc';
        ctx.lineWidth = 4;
        ctx.stroke();
      } else {
        ctx.fillRect(8, 8, w - 16, h - 16);
        ctx.strokeStyle = '#00ffcc';
        ctx.lineWidth = 4;
        ctx.strokeRect(8, 8, w - 16, h - 16);
      }

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h * 0.38, w - 48);

      ctx.fillStyle = '#00ffcc';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('🎯 กดปุ่ม Trigger เพื่อใช้งานอุปกรณ์นี้', w / 2, h * 0.72);

      this.tooltipTex.needsUpdate = true;
    }

    this.hoverTooltipMesh.position.copy(worldHitPoint);
    this.hoverTooltipMesh.position.y += 0.14;
    this.camera.getWorldPosition(this.cameraWorldPos);
    this.hoverTooltipMesh.lookAt(this.cameraWorldPos);
    this.hoverTooltipMesh.visible = true;
  }

  initTeleportReticle() {
    const ringGeo = new THREE.RingGeometry(0.2, 0.28, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8
    });
    this.teleportReticle = new THREE.Mesh(ringGeo, ringMat);
    this.teleportReticle.rotation.x = -Math.PI / 2;
    this.teleportReticle.visible = false;
    this.scene.add(this.teleportReticle);

    // Inner glowing dot
    const dotGeo = new THREE.CircleGeometry(0.08, 16);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.z = 0.001;
    this.teleportReticle.add(dot);
  }

  initVRControllers() {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -4)
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.7
    });

    const dotGeo = new THREE.RingGeometry(0.015, 0.025, 16);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x00ffcc, side: THREE.DoubleSide });

    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      controller.userData.isSqueezing = false;
      controller.userData.hoveredObject = null;
      controller.userData.floorHitPoint = null;
      controller.userData.inputSource = null;

      controller.addEventListener('connected', e => {
        controller.userData.inputSource = e.data;
        controller.userData.handedness = e.data?.handedness || (i === 0 ? 'left' : 'right');
      });
      controller.addEventListener('disconnected', () => {
        controller.userData.inputSource = null;
        controller.userData.hoveredObject = null;
        controller.userData.floorHitPoint = null;
        controller.userData.isSqueezing = false;
      });

      // Trigger (select) = ONLY press/activate equipment in the room
      controller.addEventListener('selectstart', e => this.onSelectStart(e));
      controller.addEventListener('selectend', e => this.onSelectEnd(e));
      controller.addEventListener('select', e => this.onSelect(e));

      // Grip (squeeze) = Optional floor teleportation
      controller.addEventListener('squeezestart', e => this.onSqueezeStart(e));
      controller.addEventListener('squeezeend', e => this.onSqueezeEnd(e));
      controller.addEventListener('squeeze', e => this.onSqueeze(e));

      // Visual laser line (subtle and stable)
      const line = new THREE.Line(lineGeo, lineMat.clone());
      line.name = 'laser';
      controller.add(line);

      // Dot marker
      const dot = new THREE.Mesh(dotGeo, dotMat.clone());
      dot.position.set(0, 0, -3.99);
      dot.name = 'reticle';
      controller.add(dot);

      this.cameraDolly.add(controller);
      this.controllers.push(controller);

      // Add Oculus Touch styled controller grip model
      const grip = this.renderer.xr.getControllerGrip(i);
      const controllerModel = this.createControllerModel(i === 0 ? 'left' : 'right');
      grip.add(controllerModel);
      this.cameraDolly.add(grip);
    }
  }

  createControllerModel(hand) {
    const group = new THREE.Group();

    // Ergonomic handle
    const handleGeo = new THREE.CylinderGeometry(0.016, 0.019, 0.12, 16);
    handleGeo.rotateX(Math.PI / 8);
    const handleMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      metalness: 0.2
    });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.position.set(0, -0.03, 0.02);
    group.add(handle);

    // Oculus Touch tracking sensor ring
    const ringGeo = new THREE.TorusGeometry(0.045, 0.006, 12, 24);
    ringGeo.rotateX(Math.PI / 4);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.4
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(hand === 'left' ? -0.01 : 0.01, 0.02, -0.02);
    group.add(ring);

    // Small status glow dot
    const statusGeo = new THREE.SphereGeometry(0.004, 8, 8);
    const statusMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const statusDot = new THREE.Mesh(statusGeo, statusMat);
    statusDot.position.set(0, 0.02, 0.01);
    group.add(statusDot);

    return group;
  }

  findInteractiveAncestor(obj) {
    let check = obj;
    while (check) {
      if (check.visible === false) return null;
      check = check.parent;
    }
    while (obj && !obj.userData?.name) {
      obj = obj.parent;
    }
    return obj;
  }

  triggerHaptic(controller, strength = 0.4, durationMs = 50) {
    try {
      const source = controller?.userData?.inputSource;
      if (source?.gamepad?.hapticActuators?.[0]) {
        source.gamepad.hapticActuators[0].pulse(strength, durationMs);
        return;
      }
      const session = this.renderer.xr.getSession();
      if (session && session.inputSources) {
        session.inputSources.forEach(s => {
          if (s.gamepad?.hapticActuators?.[0]) {
            s.gamepad.hapticActuators[0].pulse(strength, durationMs);
          }
        });
      }
    } catch (e) {}
  }

  onSelectStart(event) {
    const controller = event.target;
    const laser = controller.getObjectByName('laser');
    if (laser) {
      laser.material.color.setHex(0x00ffcc);
      laser.material.opacity = 1.0;
    }
  }

  onSelectEnd(event) {
    const controller = event.target;
    const laser = controller.getObjectByName('laser');
    if (laser) {
      laser.material.color.setHex(controller.userData.hoveredObject ? 0x00ffcc : 0x38bdf8);
      laser.material.opacity = controller.userData.hoveredObject ? 1.0 : 0.7;
    }
  }

  // Trigger button = ONLY interact/use equipment in the room (never moves the player)
  onSelect(event) {
    const controller = event.target;
    controller.updateMatrixWorld(true);
    this.tempMatrix.identity().extractRotation(controller.matrixWorld);

    this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tempMatrix);

    let activated = false;
    if (this.onSelectCallback) {
      activated = this.onSelectCallback(this.raycaster, controller.userData.hoveredObject);
    }

    if (activated) {
      this.triggerHaptic(controller, 0.55, 55);
    }
  }

  onSqueezeStart(event) {
    event.target.userData.isSqueezing = true;
  }

  onSqueezeEnd(event) {
    event.target.userData.isSqueezing = false;
  }

  // Grip (squeeze) button = Exit microscope view if inside it, otherwise optional floor teleportation
  onSqueeze(event) {
    const controller = event.target;
    if (this.onSqueezeExitCallback) {
      this.onSqueezeExitCallback();
      this.triggerHaptic(controller, 0.35, 40);
      controller.userData.isSqueezing = false;
      return;
    }

    if (controller.userData.floorHitPoint) {
      const pt = controller.userData.floorHitPoint;
      this.cameraDolly.position.x = Math.max(-6.5, Math.min(6.5, pt.x));
      this.cameraDolly.position.z = Math.max(-6.5, Math.min(6.5, pt.z));
      sound.playWarpTransition();
      this.triggerHaptic(controller, 0.35, 40);
      controller.userData.floorHitPoint = null;
      this.teleportReticle.visible = false;
    }
    controller.userData.isSqueezing = false;
  }

  update(delta, interactiveObjects, floorMesh) {
    if (!this.renderer.xr.isPresenting) {
      this.teleportReticle.visible = false;
      if (this.hoverTooltipMesh) this.hoverTooltipMesh.visible = false;
      return;
    }

    // 1. Process VR Thumbstick Locomotion (Left Stick = Walk, Right Stick = Snap Turn)
    this.handleThumbstickLocomotion(delta);

    // 2. Per-Controller Raycast for Equipment Highlight & Optional Grip Teleport
    let floorHitFound = false;
    let hoveredLabelText = null;
    let hoveredHitPoint = null;

    this.controllers.forEach(controller => {
      controller.userData.hoveredObject = null;
      controller.userData.floorHitPoint = null;

      this.tempMatrix.identity().extractRotation(controller.matrixWorld);
      this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
      this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tempMatrix);

      const laser = controller.getObjectByName('laser');
      const reticle = controller.getObjectByName('reticle');

      // Check interactive equipment first (priority for Trigger)
      const itemHits = this.raycaster.intersectObjects(interactiveObjects, true);
      let validItemHit = null;
      let validItemObj = null;
      for (const hit of itemHits) {
        if (hit.distance > 10.0) break;
        const obj = this.findInteractiveAncestor(hit.object);
        if (obj) {
          validItemHit = hit;
          validItemObj = obj;
          break;
        }
      }

      if (validItemHit && validItemObj) {
        controller.userData.hoveredObject = validItemObj;
        hoveredLabelText = validItemObj.userData.name;
        hoveredHitPoint = validItemHit.point;

        if (laser) {
          laser.scale.z = validItemHit.distance / 4;
          laser.material.color.setHex(0x00ffcc);
          laser.material.opacity = 1.0;
        }
        if (reticle) reticle.position.z = -validItemHit.distance + 0.01;
        return;
      }

      // Check floor for teleportation ONLY while holding Grip (squeeze)
      if (controller.userData.isSqueezing && floorMesh) {
        const floorHits = this.raycaster.intersectObject(floorMesh, false);
        if (floorHits.length > 0 && floorHits[0].distance < 12) {
          const hit = floorHits[0];
          controller.userData.floorHitPoint = hit.point.clone();
          this.teleportReticle.position.set(hit.point.x, hit.point.y + 0.01, hit.point.z);
          this.teleportReticle.visible = true;
          floorHitFound = true;

          if (laser) {
            laser.scale.z = hit.distance / 4;
            laser.material.color.setHex(0x38bdf8);
            laser.material.opacity = 0.85;
          }
          if (reticle) reticle.position.z = -hit.distance + 0.01;
          return;
        }
      }

      if (laser) {
        laser.scale.z = 1.0;
        laser.material.color.setHex(0x38bdf8);
        laser.material.opacity = 0.65;
      }
      if (reticle) reticle.position.z = -3.99;
    });

    if (!floorHitFound) {
      this.teleportReticle.visible = false;
    }

    if (this.hoverTooltipMesh) {
      this.updateHoverTooltip(hoveredLabelText, hoveredHitPoint);
    }
  }

  handleThumbstickLocomotion(delta) {
    const session = this.renderer.xr.getSession();
    if (!session || !session.inputSources) return;

    // Get Headset horizontal forward vector
    this.camera.getWorldDirection(this.forwardDir);
    this.forwardDir.y = 0;
    this.forwardDir.normalize();

    // Get right horizontal vector without GC allocation
    this.sideDir.crossVectors(this.forwardDir, UP_VECTOR).normalize();

    session.inputSources.forEach(source => {
      if (!source.gamepad) return;

      const axes = source.gamepad.axes;
      if (!axes || axes.length < 2) return;

      // Detect stick axes across Oculus Touch / OpenXR variations
      // axes[2]/axes[3] on WebXR standard, or axes[0]/axes[1]
      const rawX = Math.abs(axes[2] || 0) > 0.1 ? axes[2] : (axes[0] || 0);
      const rawY = Math.abs(axes[3] || 0) > 0.1 ? axes[3] : (axes[1] || 0);

      // Inside VR Microscope Ocular View: sticks pan slide & adjust focus instead of walking
      if (this.onOcularStickCallback) {
        if (Math.abs(rawX) > 0.22 || Math.abs(rawY) > 0.22) {
          this.onOcularStickCallback(source.handedness || 'left', rawX, rawY, delta);
        }
        return;
      }

      // Handle Left Hand: Smooth Walking (Calm and steady, no sudden jerk)
      if (source.handedness === 'left') {
        const deadzone = 0.18;
        if (Math.abs(rawX) > deadzone || Math.abs(rawY) > deadzone) {
          const speed = (this.moveSpeed || 2.4) * delta;
          const moveZ = rawY * speed;
          const moveX = rawX * speed;

          this.cameraDolly.position.addScaledVector(this.forwardDir, -moveZ);
          this.cameraDolly.position.addScaledVector(this.sideDir, moveX);

          // Constrain within lab room walls
          this.cameraDolly.position.x = Math.max(-6.5, Math.min(6.5, this.cameraDolly.position.x));
          this.cameraDolly.position.z = Math.max(-6.5, Math.min(6.5, this.cameraDolly.position.z));
        }
      }

      // Handle Right Hand: Snap Turn (prevents VR motion sickness)
      if (source.handedness === 'right') {
        const threshold = 0.55;
        if (Math.abs(rawX) > threshold) {
          if (this.canSnapTurn) {
            const dir = rawX > 0 ? -1 : 1;
            this.cameraDolly.rotation.y += dir * this.snapTurnAngle;
            this.canSnapTurn = false;
          }
        } else if (Math.abs(rawX) < 0.2) {
          this.canSnapTurn = true;
        }
      }
    });
  }
}
