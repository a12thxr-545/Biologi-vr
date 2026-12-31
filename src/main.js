import * as THREE from 'three';
import { VrBatch } from './vrBatch.js';
import { icon, setLabel } from './icons.js';
import { VRButton } from './vrButton.js';

import { ClassroomScene } from './labScene.js';
import { Outdoors } from './outdoors.js';
import { LooseProps } from './looseProps.js';
import { RealLabRoom } from './realLabRoom.js';
import { MicroscopeStation } from './microscopeStation.js';
import { addStationButtons } from './vrStationButtons.js';
import { BurnStation } from './burnStation.js';
import { HeartStation } from './heartStation.js';
import { DnaStation } from './dnaStation.js';
import { GelStation } from './gelStation.js';
import { EnzymeStation } from './enzymeStation.js';
import { LungStation, LUNG_CONDITIONS } from './lungStation.js';
import { FrogStation } from './frogStation.js';
import { HandsOn } from './handsOn.js';
import { slide, isBlocked } from './collision.js';
import { AIAvatar } from './aiAvatar.js';
import { EquipmentSetupManager } from './equipmentSetup.js';
import { VRModalPanels } from './vrPanels.js';
import { VRControlsManager } from './vrControls.js';
import { sound } from './audio.js';
import { BIOLOGY_DATA } from './quizData.js';
import { labQuest } from './labQuest.js';
import {
  setupRealisticRendering,
  tuneMaterials,
  bakeRoomProbe,
  enableStaticShadows,
  PerfHUD
} from './visualRealism.js';
import { installRoomLight, fetchRoomLight, unpackRoomLight, useRoomLight } from './roomLight.js';
import { fx } from './effects.js';
import { flames } from './flames.js';
import { FireSystem } from './fire.js';
import { Wellness } from './wellness.js';
import { Cleanup } from './cleanup.js';
import { MissionHUD } from './hud.js';
import { enrichMaterials } from './textures.js';

// Fetched while the rest is being built; see roomLight.js
const roomLightFiles = { classroom: fetchRoomLight('classroom'), lab: fetchRoomLight('lab') };

// Headsets that do the drawing themselves have far less power than a PC
const STANDALONE = /OculusBrowser|Quest|Pico/i.test(navigator.userAgent);

class BioVerseApp {
  constructor() {
    this.recordedObservations = [];

    // Human Player State (First-Person Perspective)
    this.playerEyeHeight = 1.65; // Average human eye level (1.65m)
    this.playerPosition = new THREE.Vector3(0, 0, 1.2); // Start standing in center aisle
    this.yaw = 0.0; // Horizontal head angle (0 faces -Z toward chalkboard)
    this.pitch = 0.0; // Vertical head tilt (-1.45 to +1.45 rad)
    this.walkCycle = 0.0;
    this.stepTriggered = false;

    this.isPointerLocked = false;
    this.isLookingThroughEyepiece = false;
    this.activeRoom = 'classroom'; // 'classroom' | 'lab'
    this.worldVisible = true;
    this.cameraAnimation = null;
    this.currentHoveredObject = null;

    this.keys = { forward: false, backward: false, left: false, right: false, sprint: false };
    this.lastTime = performance.now() * 0.001;
    this._playerWorldPos = new THREE.Vector3();

    this.initEngine();
    this.initClassroom();
    this.initControls();
    this.initUI();
    this.hud = new MissionHUD(this);
    this.handsOn = new HandsOn(this, [this.frogStation, this.lungStation, this.burnStation, this.heartStation, this.dnaStation, ...this.labStations]);
    this.looseProps.listenVR(this.vrControls);
    this.fire = new FireSystem(this);
    this.wellness.start();
    this.animate(0);

    // Exposed for debugging / automated checks (does not affect runtime).
    window.bioVerseApp = this;
  }

  initEngine() {
    // 1. Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1120);

    // 2. Camera Dolly for WebXR Locomotion
    this.cameraDolly = new THREE.Group();
    this.scene.add(this.cameraDolly);

    // Human Eyes Perspective Camera (FOV 70° natural human field of view)
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 140);
    this.camera.rotation.order = 'YXZ';
    this.updateCameraTransform();
    this.cameraDolly.add(this.camera);

    // 3. Renderer with WebXR (High-Performance 90FPS VR Pipeline)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // Fast static shadows (zero dynamic shadow recalculation overhead during VR)
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = STANDALONE ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    // Physically-based visual pipeline: ACES tone mapping + baked room IBL.
    // Runs once at startup, so it is free on the Quest frame budget.
    this.visualEnv = setupRealisticRendering(this.renderer, this.scene, {
      exposure: 1.0
    });

    installRoomLight();

    this.renderer.xr.enabled = true;
    this.renderer.xr.setFoveation(1); // full detail only where the eyes look most
    if (STANDALONE) this.renderer.xr.setFramebufferScaleFactor(0.7);
    document.body.appendChild(this.renderer.domElement);

    // Frame-budget HUD (enable with ?debug=1 or F3)
    this.perfHUD = new PerfHUD(this.renderer);

    // WebXR VR Session Lifecycle Listeners
    this.renderer.xr.addEventListener('sessionstart', () => {
      // Use 1.0 pixel ratio in VR to avoid heavy GPU supersampling
      this.renderer.setPixelRatio(1.0);
      // Quest has far less fill-rate: a smaller sun shadow and none from the lamps
      this.setShadowQuality(false);
      document.body.classList.add('vr-session');
      document.body.classList.remove('microscope-mode');
      this.isLookingThroughEyepiece = false;
      this.cameraAnimation = null;
      // Start the headset where the desktop player was standing
      this.cameraDolly.position.set(this.playerPosition.x, 0, this.playerPosition.z);
      this.handsOn?.putBack();
      this.looseProps?.sendHome();
      this.renderer.domElement.style.filter = '';
      this.vrButtonRows?.forEach(row => (row.visible = true));
      this.setupManager?.attachHeldTo(this.vrControls?.grips?.right || this.camera, true);
      this.vrControls?.refreshAudioLabel();
      this.updateGuidanceBanner();
      this.setHeadsetDrawing(true);
      this.refreshShadowsSoon(200);
      document.getElementById('crosshair')?.classList.add('hidden');
      document.getElementById('action-tooltip')?.classList.add('hidden');
    });

    this.renderer.xr.addEventListener('sessionend', () => {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.setHeadsetDrawing(false);
      this.setShadowQuality(true);
      this.refreshShadowsSoon(150);
      document.body.classList.remove('vr-session');
      this.handsOn?.putBack();
      this.looseProps?.sendHome();
      this.vrButtonRows?.forEach(row => (row.visible = false));
      // Hand the headset's spot back to the desktop camera and undo the dolly
      const bounds = this.activeRoomBounds();
      const head = this.camera.getWorldPosition(new THREE.Vector3());
      this.playerPosition.set(THREE.MathUtils.clamp(head.x, -bounds.x, bounds.x), 0, THREE.MathUtils.clamp(head.z, -bounds.z, bounds.z));
      this.cameraDolly.position.set(0, 0, 0);
      this.cameraDolly.rotation.set(0, 0, 0);
      this.updateCameraTransform();
      this.microStation?.exitVROcularView();
      this.vrPanels?.close();
      this.setClassroomWorldVisible(true);
      this.setupManager?.attachHeldTo(this.camera, false);
      if (this.vrControls) {
        this.vrControls.isOcularMode = false;
        this.vrControls.onOcularStickCallback = null;
        this.vrControls.onSqueezeExitCallback = null;
      }
      document.getElementById('crosshair')?.classList.remove('hidden');
    });

    // 4. VR Button
    const vrBtn = VRButton.createButton(this.renderer);
    vrBtn.id = 'vr-button';
    document.body.appendChild(vrBtn);

    // 5. Window resize handler
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (!this.renderer.xr.isPresenting) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    });
  }

  /** Pick the uncut frog up off the table, to carry back to its tank. */
  takeFrogBack() {
    if (this.frogStation.cutStarted) {
      fx.label(this.frogStation.basePosition.clone().add(new THREE.Vector3(0, 0.5, 0)), 'เริ่มผ่าแล้ว คืนกบไม่ได้', '#b45309', 0.7);
      return;
    }
    this.handsOn?.putBack();
    if (this.setupManager.takeBack('frog')) this.updateGuidanceBanner();
    this.refreshShadowsSoon();
  }

  /** Pick the lungs up off the table, to put back in the fridge. */
  takeLungsBack() {
    if (this.lungStation.dropping) return; // a sample is still sinking
    this.handsOn?.putBack();
    if (this.setupManager.takeBack('lungs')) this.updateGuidanceBanner();
    this.refreshShadowsSoon();
  }

  /** What the HTML panel offers, as buttons on the tables for headset players. */
  buildVRStationButtons() {
    const again = st => [':refresh: เริ่มใหม่', () => st.reset()];
    const frog = this.frogStation;
    const lungs = this.lungStation;
    return [
      ...[this.burnStation, this.heartStation, this.dnaStation, ...this.labStations].map(st => addStationButtons(st, [again(st)])),
      addStationButtons(frog, [
        again(frog),
        [':frog: หยิบคืน', () => this.takeFrogBack()],
        [':tag: ป้ายชื่อ', () => frog.toggleLabels()],
        [':help: ทายอวัยวะ', () => (frog.quiz ? frog.endQuiz() : frog.startQuiz())]
      ]),
      addStationButtons(lungs, [
        ...Object.entries(LUNG_CONDITIONS).map(([id, c]) => [c.label, () => lungs.setCondition(id)]),
        ['หายใจอัตโนมัติ', () => lungs.toggleAuto()],
        ['ดูถุงลม', () => lungs.toggleAirways()],
        [':lungs: หยิบคืน', () => this.takeLungsBack()]
      ])
    ];
  }

  updateCameraTransform() {
    this.camera.position.set(this.playerPosition.x, this.playerEyeHeight, this.playerPosition.z);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  initClassroom() {
    // 1. School Biology Classroom Environment
    this.classroomScene = new ClassroomScene(this.scene);

    // 1.5 Second physical room: a modern research/biology lab with its own
    // geometry, lighting, teleport floor and interactive props.
    this.labRoom = new RealLabRoom(this.scene);
    this.labRoom.setClassroomActive(true);
    this.labRoom.setVisible(false);

    // Advanced experiments on its two island benches
    this.gelStation = new GelStation(this.labRoom.group, new THREE.Vector3(-1.95, 0.96, 0.35));
    this.enzymeStation = new EnzymeStation(this.labRoom.group, new THREE.Vector3(3.05, 0.96, 0.35));
    this.labStations = [this.gelStation, this.enzymeStation];

    // The campus outside the windows of whichever room is in use
    this.outdoors = new Outdoors(this.scene);
    this.outdoors.face(-7.5, 0, -Math.PI / 2);

    // 2. Station 1: Compound Microscope on Front-Left Pod (-2.2, 0.81, -2.4)
    this.microStation = new MicroscopeStation(this.scene, new THREE.Vector3(-2.2, 0.81, -2.4));

    // 3-5. Hands-on experiments: burning food, pig heart and banana DNA
    this.burnStation = new BurnStation(this.scene, new THREE.Vector3(2.2, 0.81, -2.4));
    this.heartStation = new HeartStation(this.scene, new THREE.Vector3(-2.2, 0.81, 1.8));
    this.dnaStation = new DnaStation(this.scene, new THREE.Vector3(2.2, 0.81, 1.8));

    // Animal experiments on the back benches (always set up)
    this.lungStation = new LungStation(this.scene);
    this.frogStation = new FrogStation(this.scene);

    // 6. Human AI Biology Teacher Avatar in Front Center Aisle
    this.aiAvatar = new AIAvatar(this.scene, new THREE.Vector3(0.35, 0, -4.3));

    // 7. Equipment Pickup & Placement Setup Workflow + Continuous Guidance
    this.setupManager = new EquipmentSetupManager(this.scene, {
      microscope: this.microStation,
      burn: this.burnStation,
      heart: this.heartStation,
      dna: this.dnaStation,
      lungs: this.lungStation,
      frog: this.frogStation
    });
    this.setupManager.attachHeldTo(this.camera, false);

    // 8. 3D VR Modal Panels (Lab Notebook & Quiz triggered from VR Joystick Menu)
    this.vrPanels = new VRModalPanels(this.scene, this.camera);

    this.vrButtonRows = this.buildVRStationButtons();

    // Sink, medicine cabinet and what happens to those who skip washing
    this.wellness = new Wellness(this);
    this.cleanup = new Cleanup(this); // bins and paper towels

    // Whatever is not furniture can be picked up
    const { labRoom, classroomScene, setupManager } = this;
    this.looseProps = new LooseProps(this, {
      classroom: { group: classroomScene.group, solids: [classroomScene.group, setupManager.group], skip: [setupManager.cabinets.group, this.wellness.door, ...this.wellness.running, ...this.cleanup.lids], interactive: classroomScene.interactiveObjects },
      lab: { group: labRoom.group, solids: [labRoom.group], skip: [labRoom.sash, labRoom.rotor, labRoom.lid, ...this.wellness.running, ...this.cleanup.lids], interactive: labRoom.interactiveObjects }
    });

    this.cleanup.start(this.looseProps);

    // Collect in-world interactables per room. Only the active room's list
    // is raycast, so hidden rooms cost nothing and cannot be clicked through.
    this.classroomInteractiveObjects = [
      ...this.classroomScene.interactiveObjects,
      ...this.setupManager.interactiveObjects,
      ...this.microStation.interactiveObjects,
      ...this.burnStation.interactiveObjects,
      ...this.heartStation.interactiveObjects,
      ...this.dnaStation.interactiveObjects,
      ...this.lungStation.interactiveObjects,
      ...this.frogStation.interactiveObjects,
      ...this.aiAvatar.interactiveObjects,
      ...this.wellness.interactiveObjects,
      ...this.labRoom.classroomInteractiveObjects
    ];
    this.labRoomInteractiveObjects = [...this.labRoom.interactiveObjects, ...this.labStations.flatMap(st => st.interactiveObjects)];
    this.interactiveObjects = [...this.classroomInteractiveObjects];

    // Balance IBL per material and bake one static shadow pass for all props.
    fx.init(this.scene);
    flames.init(this.scene);
    enrichMaterials(this.scene);
    tuneMaterials(this.scene, 1.0);
    enableStaticShadows(this.scene);
    this.setShadowQuality(true);
    this.loadRoomLight();
    // The teacher's model arrives later than the rest: ready it at once, not when it comes into view
    this.aiAvatar.teacher.ready.then(() => {
      if (this.headset) this.headset.cold = true;
      else this.renderer.compile(this.scene, this.camera);
    });
    this.bakeProbe();
    this.refreshShadowsSoon(260);
  }

  /** Desktop gets a sharp sun shadow and soft lamp or fire shadows; a headset gets the light version. */
  setShadowQuality(high) {
    const size = high ? Math.min(4096, this.renderer.capabilities.maxTextureSize) : 2048; // drawn only when something has moved, so a sharp one costs nothing per frame
    this.classroomScene?.setShadowMapSize(size);
    this.labRoom?.setShadowMapSize(size);
    if (this.classroomScene) this.classroomScene.fillLight.castShadow = high;
    [this.classroomScene, this.labRoom].forEach(room => room?.shafts.userData.setQuality(high));
  }

  /** While a headset is on, still things are drawn together (see vrBatch.js). */
  setHeadsetDrawing(on) {
    this.headset = on ? { batches: {} } : (Object.values(this.headset?.batches || {}).forEach(b => b.dispose()), null);
    this.scene.matrixWorldAutoUpdate = !on;
    if (!on) [this.classroomScene, this.labRoom].forEach(r => (r.group.matrixWorldAutoUpdate = true));
    this.outdoors.group.visible = this.worldVisible;
    this.vrPace = null;
    if (on) this.prepareHeadsetFrame();
  }

  /** Draw all round once, very small: shaders and textures are ready before they first come into view. */
  warmUp() {
    const { renderer, scene } = this;
    const target = new THREE.WebGLRenderTarget(32, 32);
    // Same colours and tone mapping as the headset's own picture, so the same shaders are made
    target.isXRRenderTarget = true;
    target.texture.colorSpace = renderer.outputColorSpace;
    const eye = new THREE.PerspectiveCamera(100, 1, 0.05, 140);
    const { enabled } = renderer.xr;
    const before = renderer.getRenderTarget();
    renderer.xr.enabled = false;
    // Things that only show up later too: lasers, labels, flames, experiment parts.
    // Not what brings its own lights, since that changes every shader.
    const away = this.activeRoom === 'lab' ? this.classroomScene.group : this.labRoom.group;
    const shown = [];
    const reveal = o => {
      if (o === away) return;
      if (!o.visible) {
        let lit = false;
        o.traverse(c => (lit ||= c.isLight));
        if (lit) return;
        shown.push(o);
        o.visible = true;
      }
      o.children.forEach(reveal);
    };
    const parts = this.headset.batches[this.activeRoom];
    const reach = new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4)));
    for (let i = 0; i < 3; i++) parts.update(reach, new THREE.Vector3(0, 1.6, 0)); // every mesh looked at once, before revealing
    reveal(scene);
    for (const [x, y] of [[0, 0], [0, 1.57], [0, 3.14], [0, -1.57], [-1.57, 0], [1.57, 0]]) {
      eye.position.set(0, 1.6, 0);
      eye.rotation.set(x, y, 0, 'YXZ');
      eye.updateMatrixWorld(true);
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
    }
    renderer.setRenderTarget(before);
    renderer.xr.enabled = enabled;
    shown.forEach(o => (o.visible = false));
    target.dispose();
  }

  /** Sunbeams are the one costly part of the light: fade them out if the headset keeps missing frames. */
  keepHeadsetSmooth(delta) {
    const p = (this.vrPace ??= { frames: -180, late: 0, strength: 1, fading: false }); // the first seconds are loading
    if (p.strength <= 0) return;
    if (p.fading) {
      p.strength = Math.max(0, p.strength - delta);
      [this.classroomScene, this.labRoom].forEach(room => room.shafts.userData.strength(p.strength));
      return;
    }
    const rate = this.renderer.xr.getSession()?.frameRate || 72;
    if (++p.frames > 0 && delta > 1.5 / rate) p.late++;
    if (p.frames < rate * 3) return;
    p.fading = p.late > p.frames * 0.1;
    p.frames = p.late = 0;
  }

  /** On a PC too slow for full sharpness, draw fewer pixels until it is smooth. */
  keepSmooth(delta) {
    const s = (this.smooth ??= { time: 0, frames: -90, tries: 0 });
    if (s.done || document.hidden) return;
    if (++s.frames <= 0) return;
    s.time += delta;
    if (s.frames < 90) return;
    const took = s.time / s.frames;
    s.frames = -10;
    s.time = 0;
    const now = this.renderer.getPixelRatio();
    // Fewer pixels changed nothing (a battery saver holding back the browser): sharp again
    if (s.last && took > s.last * 0.92) {
      this.renderer.setPixelRatio(s.sharp);
      s.done = true;
      return;
    }
    s.last = null;
    if (took < 0.021 || now <= 1) return;
    s.last = took;
    s.sharp = now;
    this.renderer.setPixelRatio(Math.max(1, now - 0.5));
  }

  prepareHeadsetFrame() {
    const { headset: h, activeRoom } = this;
    const [room, away] = activeRoom === 'lab' ? [this.labRoom, this.classroomScene] : [this.classroomScene, this.labRoom];
    if (h.room !== activeRoom) {
      // The room out of sight stands still
      [room, away].forEach(r => (r.group.matrixWorldAutoUpdate = r === room));
      room.group.updateMatrixWorld(true);
      h.room = activeRoom;
    }
    this.scene.updateMatrixWorld();
    if (!h.batches[activeRoom]) {
      h.cold = true;
      h.batches[activeRoom] = new VrBatch(this.scene, [
        this.outdoors.group, this.cameraDolly, this.aiAvatar.group, away.group, ...Object.values(h.batches).map(b => b.group)
      ]);
    }
    for (const [name, batch] of Object.entries(h.batches)) batch.group.visible = name === activeRoom && this.worldVisible;

    if (h.cold && this.worldVisible) {
      h.cold = false;
      this.warmUp();
    }

    // The campus is only drawn while a window is in view
    const camera = this.renderer.xr.isPresenting ? this.renderer.xr.getCamera() : this.camera;
    const { at, size: [w, tall], facing } = room.lightPlan().windows;
    h.view ??= new THREE.Frustum();
    h.eye ??= new THREE.Vector3();
    h.view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    h.view.planes.forEach(plane => (plane.constant += 0.3)); // the head keeps turning while this frame is drawn
    if (this.worldVisible) h.batches[activeRoom].update(h.view, h.eye.setFromMatrixPosition(camera.matrixWorld));
    const span = new THREE.Vector3(facing[0] ? 0.2 : w, tall, facing[2] ? 0.2 : w).addScalar(1.4); // room for a quick turn of the head
    this.outdoors.group.visible = this.worldVisible && at.some(p => h.view.intersectsBox(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...p), span)));
  }

  /** Bounced light made beforehand. A file that comes late is used as soon as it is in. */
  loadRoomLight() {
    this.roomLight = {};
    const plans = { classroom: this.classroomScene, lab: this.labRoom };
    this.roomLightReady = Promise.all(Object.entries(roomLightFiles).map(async ([name, file]) => {
      const bytes = await file;
      const light = bytes && unpackRoomLight(bytes, { ...plans[name].lightPlan(), probe: new THREE.Vector3(0, 1.7, 0) });
      if (!light) return;
      this.roomLight[name] = light;
      if (this.activeRoom !== name || !this.worldVisible) return;
      useRoomLight(light);
      if (this.probes) delete this.probes[name];
      this.bakeProbe();
    }));
  }

  /** ?bake=1: work the light out again for both rooms and download the files. */
  async rebakeLight() {
    const { bakeRoomLight, saveRoomLight } = await import('./roomLightBake.js');
    const files = {};
    for (const name of ['classroom', 'lab']) {
      this.switchRoom(name);
      const room = name === 'lab' ? this.labRoom : this.classroomScene;
      this.scene.updateMatrixWorld(true);
      files[name] = await saveRoomLight(bakeRoomLight(this.renderer, this.scene, {
        ...room.lightPlan(), sun: room.sunLight, skip: [this.outdoors.group, this.cameraDolly, this.aiAvatar.group]
      }), name);
    }
    return files;
  }

  /** Each room's own reflection probe, taken the first time the room is shown. */
  bakeProbe() {
    this.probes ??= {};
    if (this.probes[this.activeRoom]) return;
    const started = performance.now();
    this.cameraDolly.visible = false;
    this.renderer.shadowMap.needsUpdate = true;
    try {
      this.scene.updateMatrixWorld(true);
      this.scene.environment = this.probes[this.activeRoom] = bakeRoomProbe(this.renderer, this.scene);
    } catch (err) {
      console.warn('[realism] room probe unavailable, keeping the studio one', err);
    }
    this.cameraDolly.visible = true;
    this.probeTime = Math.round(performance.now() - started);
  }

  /**
   * Re-bake the static shadow map after a scene change (equipment placed,
   * station revealed, held item picked up). Debounced so a burst of clicks
   * only costs one shadow pass. Keeps runtime shadows at zero cost.
   */
  refreshShadowsSoon(delay = 120) {
    if (!this.renderer) return;
    if (this._shadowRefreshTimer) clearTimeout(this._shadowRefreshTimer);
    this._shadowRefreshTimer = setTimeout(() => {
      this._shadowRefreshTimer = null;
      this.renderer.shadowMap.needsUpdate = true;
    }, delay);
  }

  /**
   * Show/hide the physical world. Which world is shown depends on the active
   * room; the eyepiece views still hide both worlds as before.
   */
  setClassroomWorldVisible(visible) {
    this.worldVisible = visible;
    const inClassroom = visible && this.activeRoom === 'classroom';
    const inLab = visible && this.activeRoom === 'lab';
    if (this.probes?.[this.activeRoom]) this.scene.environment = this.probes[this.activeRoom];
    useRoomLight(visible ? this.roomLight?.[this.activeRoom] : null);

    if (this.outdoors) {
      this.outdoors.group.visible = visible;
      if (inLab) this.outdoors.face(0, -6.5, Math.PI);
      else this.outdoors.face(-7.5, 0, -Math.PI / 2);
    }
    this.labRoom?.setVisible(inLab);
    this.labRoom?.setClassroomActive(inClassroom);
    this.classroomScene?.setVisible(inClassroom);
    if (this.aiAvatar?.group) this.aiAvatar.group.visible = inClassroom;
    this.setupManager?.setVisible(inClassroom);
    if (this.microStation?.group) this.microStation.group.visible = inClassroom && this.microStation.isPlaced;
    [this.burnStation, this.heartStation, this.dnaStation].forEach(st => {
      if (st) st.group.visible = inClassroom && st.isPlaced;
    });
    if (this.lungStation) this.lungStation.group.visible = inClassroom && this.lungStation.isPlaced;
    if (this.frogStation) this.frogStation.group.visible = inClassroom && this.frogStation.isPlaced;

    if (visible) {
      this.updateGuidanceBanner(inLab
        ? ':flask: ห้องแล็บวิจัย: โต๊ะซ้ายสืบคดีด้วย DNA โต๊ะขวาเอนไซม์กับอุณหภูมิ (กด L เพื่อกลับ)'
        : null);
    }
    this.updateRoomUI();
  }

  /** Switch between the original classroom and the new research lab. */
  switchRoom(room) {
    if (room !== 'classroom' && room !== 'lab') return;
    if (room === this.activeRoom) return;

    sound.ensureContext();
    sound.playClick();
    if (this.isLookingThroughEyepiece || this.microStation?.vrOcularMode) {
      this.toggleEyepieceView(false);
    }
    this.vrPanels?.close();
    if (document.pointerLockElement) document.exitPointerLock();

    this.activeRoom = room;
    this.playerEyeHeight = 1.65;
    this.playerPosition.set(0, 0, room === 'lab' ? 4.2 : 1.2);
    this.yaw = 0;
    this.pitch = 0;
    this.cameraDolly.position.set(0, 0, 0);
    this.cameraAnimation = null;
    this.updateCameraTransform();

    this.interactiveObjects = room === 'lab'
      ? [...this.labRoomInteractiveObjects]
      : [...this.classroomInteractiveObjects];

    this.setClassroomWorldVisible(true);
    this.bakeProbe();
    this.refreshShadowsSoon(240);
  }

  /** Keep the DOM header in sync with the active room. */
  updateRoomUI() {
    const isLab = this.activeRoom === 'lab';
    const title = document.querySelector('.room-title');
    const tag = document.querySelector('.room-tag');
    const icon = document.getElementById('room-switch-icon');
    const label = document.getElementById('room-switch-label');
    const btn = document.getElementById('room-switch-btn');
    if (title) title.textContent = isLab ? 'ห้องปฏิบัติการวิจัยชีววิทยา' : 'ห้องปฏิบัติการชีววิทยา';
    if (tag) tag.textContent = isLab ? 'Research Lab · 3D & VR' : '3D & VR Classroom';
    if (icon) icon.setAttribute('href', isLab ? '#ic-school' : '#ic-flask');
    if (label) label.textContent = isLab ? 'กลับห้องเรียน' : 'ห้องแล็บใหม่';
    if (btn) btn.title = isLab ? 'กลับไปห้องเรียนเดิม (คีย์ L)' : 'ไปห้องปฏิบัติการวิจัยใหม่ (คีย์ L)';
  }

  updateGuidanceBanner(customMessage = null) {
    const msg = customMessage || this.setupManager?.getGuidanceText() || '';
    const banner = document.getElementById('guidance-banner');
    if (banner && msg) setLabel(banner, msg);
    this.vrControls?.setHandMenuGuidance(msg);
    if (msg) this.aiAvatar?.setGuidanceHint(msg);
  }

  initControls() {
    // WebXR Controllers with locomotion and cameraDolly
    this.vrControls = new VRControlsManager(this.renderer, this.scene, this.camera, this.cameraDolly);
    this.vrControls.isFloorBlocked = point => isBlocked(this.activeRoom, point.x, point.z);
    this.vrControls.onControllerGripConnected = (hand, grip) => {
      if (hand === 'left') this.microStation.attachVROcularMenu(grip);
      if (hand === 'right' && this.renderer.xr.isPresenting) {
        this.setupManager?.attachHeldTo(grip, true);
      }
    };
    this.microStation.attachVROcularMenu(this.vrControls.grips.left);
    this.vrControls.onSelectCallback = (raycaster, fallbackObj) => this.handleRaycastSelect(raycaster, fallbackObj);

    this.vrControls.onHandMenuAction = action => {
      sound.ensureContext();
      sound.playClick();
      if (action === 'notebook') {
        this.vrPanels?.openNotebook(this.recordedObservations);
      } else if (action === 'quiz') {
        this.vrPanels?.openQuiz();
      } else if (action === 'ai_guide') {
        this.camera.getWorldPosition(this._playerWorldPos);
        const advice = this.aiAvatar.interact(this._playerWorldPos, labQuest, this.setupManager);
        this.updateGuidanceBanner(advice);
      } else if (action === 'toggle_audio') {
        sound.isMuted = !sound.isMuted;
        const audioBtn = document.getElementById('audio-toggle-btn');
        const audioIcon = document.getElementById('audio-icon');
        if (audioIcon) audioIcon.setAttribute('href', sound.isMuted ? '#ic-mute' : '#ic-volume');
        if (audioBtn) audioBtn.style.color = sound.isMuted ? '#ef4444' : '#e2e8f0';
        this.vrControls.refreshAudioLabel();
      }
    };

    this.updateGuidanceBanner();

    // Keyboard Walking Controls (W, A, S, D, Arrow keys, Shift)
    window.addEventListener('keydown', e => this.handleKeyEvent(e, true));
    window.addEventListener('keyup', e => this.handleKeyEvent(e, false));

    // Pointer Lock Listeners for authentic First-Person Human Mouse Look
    document.addEventListener('pointerlockchange', () => {
      this.isPointerLocked = document.pointerLockElement === document.body || document.pointerLockElement === this.renderer.domElement;
      if (this.isPointerLocked) document.getElementById('walk-hint')?.classList.remove('open');
    });

    // Mouse Look via Pointer Lock (FPS style)
    window.addEventListener('mousemove', e => {
      if (this.renderer.xr.isPresenting || this.isLookingThroughEyepiece) return;

      if (this.isPointerLocked) {
        const sensitivity = 0.0022;
        this.yaw -= e.movementX * sensitivity;
        this.pitch -= e.movementY * sensitivity;
        this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch)); // Clamp look down/up ~82°
        this.camera.rotation.y = this.yaw;
        this.camera.rotation.x = this.pitch;
      }
    });

    // Drag-to-look support when pointer lock is not active (e.g. touch / laptop trackpad)
    let isDragging = false;
    let lastX = 0, lastY = 0;

    this.pointerRaycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.renderer.domElement.addEventListener('pointerdown', e => {
      const quizOpen = !document.getElementById('quiz-modal')?.classList.contains('hidden');
      const notebookOpen = !document.getElementById('lab-notebook-modal')?.classList.contains('hidden');
      const aiOpen = !document.getElementById('ai-dialogue-panel')?.classList.contains('hidden');

      // Ignore if clicking on UI overlays or while a modal is open
      if (
        quizOpen ||
        notebookOpen ||
        aiOpen ||
        e.target.closest('#classroom-header') ||
        e.target.closest('#quiz-modal') ||
        e.target.closest('#lab-notebook-modal') ||
        e.target.closest('#ai-dialogue-panel') ||
        e.target.closest('#ocular-view-overlay') ||
        e.target.closest('#touch-dpad') ||
        e.target.closest('#vr-button')
      ) {
        return;
      }

      sound.ensureContext();

      // 1. If currently aiming crosshair at an interactable object, activate it
      if (this.currentHoveredObject) {
        this.activateInteractiveObject(this.currentHoveredObject);
        return;
      }

      // 2. Raycast immediately from center crosshair (when pointer locked) or clicked screen coords
      if (this.isPointerLocked) {
        this.pointer.set(0, 0);
      } else {
        this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      }
      this.pointerRaycaster.setFromCamera(this.pointer, this.camera);
      const clickedHits = this.pointerRaycaster.intersectObjects(this.interactiveObjects, true);
      for (const hit of clickedHits) {
        if (hit.distance <= 4.5) {
          const obj = this.findInteractiveAncestor(hit.object);
          if (obj) {
            this.activateInteractiveObject(obj);
            return;
          }
        }
      }

      // 3. If not looking through eyepiece and not pointer locked, request pointer lock for FPS human look
      // (not at a table, where the free mouse is needed to pick things up)
      if (!this.isLookingThroughEyepiece && !this.isPointerLocked && !this.hud?.open && !('ontouchstart' in window)) {
        this.renderer.domElement.requestPointerLock()?.catch?.(() => {});
      }

      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });

    window.addEventListener('pointermove', e => {
      if (this.isPointerLocked || !isDragging || this.isLookingThroughEyepiece) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      const sensitivity = 0.003;
      this.yaw -= dx * sensitivity;
      this.pitch -= dy * sensitivity;
      this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch));
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
    });

    window.addEventListener('pointerup', () => { isDragging = false; });
    window.addEventListener('pointercancel', () => { isDragging = false; });

    // Center screen raycaster for first-person crosshair targeting
    this.centerRaycaster = new THREE.Raycaster();
    this.centerScreen = new THREE.Vector2(0, 0);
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

  handleRaycastSelect(raycaster, fallbackObj = null) {
    sound.ensureContext();
    // The trigger is holding something, so it is not a click
    if (this.handsOn?.busy) return true;
    if (this.looseProps.held) {
      if (this.looseProps.held.prop.use) this.looseProps.endPress();
      else this.looseProps.release();
      return true;
    }
    let targets = this.interactiveObjects;
    if (this.renderer.xr.isPresenting) {
      if (this.microStation.vrOcularMode) {
        targets = this.microStation.vrInteractiveObjects;
      } else if (this.vrPanels?.isOpen) {
        targets = this.vrPanels.interactiveObjects;
      }
    }
    const hits = raycaster.intersectObjects(targets, true);

    for (const hit of hits) {
      if (hit.distance <= 10.0) {
        const obj = this.findInteractiveAncestor(hit.object);
        if (obj) {
          this.activateInteractiveObject(obj);
          return true;
        }
      }
    }

    if (fallbackObj) {
      this.activateInteractiveObject(fallbackObj);
      return true;
    }

    return false;
  }

  activateInteractiveObject(obj) {
    sound.ensureContext();
    const data = obj.userData;
    if (!data) return;

    // Any interaction may change silhouettes (pickup / placement / station
    // state), so schedule one static shadow re-bake.
    this.refreshShadowsSoon();

    if (data.stationButton) {
      sound.playClick();
      data.stationButton();
      return;
    }

    // 0. VR Modal Panels (Quiz / Lab Notebook opened from VR Joystick Menu)
    if (data.vrModalAction && this.vrPanels?.handleClick(obj)) {
      return;
    }

    // 0.3 Sink and medicine cabinet
    if (this.wellness.handleClick(obj)) return;

    // 0.4 Frog tank and specimen fridge
    if (this.setupManager.cabinets.handleClick(obj)) {
      this.updateGuidanceBanner();
      return;
    }

    // 0.5 Equipment Pickup & Placement Workflow
    if (data.isEquipmentPickup) {
      if (this.setupManager.pickUp(data.equipmentId)) {
        this.updateGuidanceBanner();
      }
      return;
    }

    if (data.isDropZone) {
      const res = this.setupManager.tryPlace(data.targetId);
      if (res.ok) {
        this.aiAvatar.play('cheer', 2.2);
        this.wellness.placed();
      }
      this.updateGuidanceBanner(res.message);
      return;
    }

    // 0.8 Second room: doors, instruments and safety equipment
    if (this.labRoom?.handleClick(obj, this)) {
      return;
    }

    // 1. Chalkboard in front of classroom
    if (data.isChalkboard) {
      sound.playClick();
      this.classroomScene.nextChalkPage();
      return;
    }

    // 2. Loose things: pick up and carry
    if (data.loose) {
      this.looseProps.pick(obj, this.renderer.xr.isPresenting ? this.vrControls.selecting : null);
      return;
    }

    // 2.2 Desk Lab Notebook
    if (data.isNotebook) {
      sound.playClick();
      if (this.renderer.xr.isPresenting) {
        this.vrPanels?.openNotebook(this.recordedObservations);
      } else {
        if (document.pointerLockElement) document.exitPointerLock();
        this.renderLabNotebook();
        document.getElementById('lab-notebook-modal')?.classList.remove('hidden');
      }
      return;
    }

    // 2.5 Human AI Biology Teacher Avatar
    if (data.isAIAvatar) {
      this.camera.getWorldPosition(this._playerWorldPos);
      const reply = this.aiAvatar.interact(this._playerWorldPos, labQuest, this.setupManager);

      if (!this.renderer.xr.isPresenting) {
        if (document.pointerLockElement) document.exitPointerLock();
        const panel = document.getElementById('ai-dialogue-panel');
        const replyBox = document.getElementById('ai-reply-box');
        if (replyBox) replyBox.textContent = reply;
        panel?.classList.remove('hidden');
      }
      return;
    }

    // 3. Microscope Station In-World Interactions
    const microRes = this.microStation.handleClick(obj);
    if (microRes) this.wellness.touch(this.microStation);
    if (data.isSlidePick || microRes === 'vr_slide') labQuest.completeTask('slide');
    if (data.isStainBottle || microRes === 'vr_stain') labQuest.completeTask('stain');
    if ((data.isPowerSwitch || microRes === 'vr_power') && this.microStation.lightOn) labQuest.completeTask('light');
    if ((data.isKnob || microRes === 'vr_focus') && Math.abs(this.microStation.focusValue - 50) < 3) labQuest.completeTask('focus');
    if ((data.isNosepiece || microRes === 'vr_mag') && this.microStation.currentObjective >= 40) labQuest.completeTask('magnify');

    if (microRes === 'toggle_eyepiece') {
      this.toggleEyepieceView();
      return;
    }
    if (microRes === 'vr_snap') {
      this.recordMicroscopeObservation();
      return;
    }
    if (microRes) return;

    // 4. Hands-on experiments
    if ([this.burnStation, this.heartStation, this.dnaStation, this.lungStation, this.frogStation, ...this.labStations].some(st => st.handleClick(obj))) {
      return;
    }
  }

  toggleEyepieceView(forceState) {
    // In VR mode, switch into a completely separate VR Microscope Layout (classroom world hidden)
    if (this.renderer.xr.isPresenting) {
      sound.playClick();
      const targetVRState = forceState !== undefined ? forceState : !this.microStation.vrOcularMode;

      if (targetVRState) {
        this.vrPanels?.close();
        this.setClassroomWorldVisible(false);
        this.vrControls.isOcularMode = true;
        this.microStation.enterVROcularView(this.camera);
        labQuest.completeTask('eyepiece');
        if (Math.abs(this.microStation.focusValue - 50) < 3) labQuest.completeTask('focus');
        if (this.microStation.currentObjective >= 40) labQuest.completeTask('magnify');

        // Left stick pans slide; Right stick adjusts fine focus inside the microscope (throttled per hand for 90FPS stability)
        const lastStickUpdate = { left: 0, right: 0 };
        let lastKnobSound = 0;
        this.vrControls.onOcularStickCallback = (hand, rawX, rawY, delta) => {
          const now = performance.now();
          const handKey = hand === 'right' ? 'right' : 'left';
          if (now - lastStickUpdate[handKey] < 33) return;
          const prev = lastStickUpdate[handKey];
          const stepDt = prev ? Math.min(0.1, (now - prev) * 0.001) : delta;
          lastStickUpdate[handKey] = now;

          if (handKey === 'left') {
            this.microStation.panStage(rawX * 180 * stepDt, rawY * 180 * stepDt);
          } else {
            const allowSound = (now - lastKnobSound) > 150;
            if (allowSound) lastKnobSound = now;
            this.microStation.adjustFocus(-rawY * 22 * stepDt, !allowSound);
            if (Math.abs(this.microStation.focusValue - 50) < 3) {
              labQuest.completeTask('focus');
            }
          }
        };
        this.vrControls.onSqueezeExitCallback = () => this.toggleEyepieceView(false);
      } else {
        this.microStation.exitVROcularView();
        this.vrControls.isOcularMode = false;
        this.setClassroomWorldVisible(true);
        this.vrControls.onOcularStickCallback = null;
        this.vrControls.onSqueezeExitCallback = null;
      }
      return;
    }

    const targetState = forceState !== undefined ? forceState : !this.isLookingThroughEyepiece;
    this.isLookingThroughEyepiece = targetState;

    sound.playClick();

    // Release pointer lock when dipping into eyepiece so mouse controls optical stage & focus
    if (this.isLookingThroughEyepiece && document.pointerLockElement) {
      document.exitPointerLock();
    }

    const startPos = this.camera.position.clone();
    const startYaw = this.yaw;
    const startPitch = this.pitch;

    let targetPos, targetYaw, targetPitch;
    if (this.isLookingThroughEyepiece) {
      labQuest.completeTask('eyepiece');
      // Player physically bends forward and leans eyes right down into the binocular eyepieces
      targetPos = new THREE.Vector3(-2.2, 1.485, -2.26);
      targetPitch = -0.52; // Looking down at angle of ~30° into ocular tubes
      targetYaw = 0.0;
    } else {
      // Player stands naturally upright beside the desk
      targetPos = new THREE.Vector3(this.playerPosition.x, this.playerEyeHeight, this.playerPosition.z);
      targetPitch = 0.0;
      targetYaw = this.yaw;
    }

    this.cameraAnimation = {
      startPos,
      targetPos,
      startPitch,
      targetPitch,
      startYaw,
      targetYaw,
      progress: 0,
      duration: 0.4
    };

    if (this.ocularTimeout) {
      clearTimeout(this.ocularTimeout);
      this.ocularTimeout = null;
    }

    const ocularMask = document.getElementById('ocular-view-overlay');
    const classroomLayout = document.getElementById('classroom-layout');
    if (ocularMask) {
      if (this.isLookingThroughEyepiece) {
        this.microStation.updateMicroscopeDisplay();
        this.copyEyepieceView();
        this.syncEyepieceControls();
        this.ocularTimeout = setTimeout(() => {
          document.body.classList.add('microscope-mode');
          classroomLayout?.classList.add('hidden');
          ocularMask.classList.remove('hidden');
        }, 180);
      } else {
        document.body.classList.remove('microscope-mode');
        classroomLayout?.classList.remove('hidden');
        ocularMask.classList.add('hidden');
      }
    }
  }

  /** Put the latest specimen picture and readings on the eyepiece screen. */
  copyEyepieceView() {
    const micro = this.microStation;
    micro.flushDisplay();
    if (this.eyepieceVersion === micro.version) return;
    this.eyepieceVersion = micro.version;
    const canvas = document.getElementById('eyepiece-canvas');
    canvas?.getContext('2d').drawImage(micro.displayCanvas, 0, 0, canvas.width, canvas.height);
    this.updateEyepieceHUD();
  }

  updateEyepieceHUD() {
    const spData = BIOLOGY_DATA.specimens[this.microStation.currentSpecimen];
    const titleEl = document.getElementById('eye-specimen-title');
    const metaEl = document.getElementById('eye-specimen-meta');
    const focusBadge = document.getElementById('eye-focus-status');

    if (titleEl && spData) {
      titleEl.textContent = `${spData.nameTh}`;
    }

    if (metaEl && spData) {
      const mag = this.microStation.currentObjective;
      const stainName = this.microStation.currentStain === 'none'
        ? 'ไม่ย้อมสี (None)'
        : this.microStation.currentStain === 'iodine'
        ? 'สารละลายไอโอดีน (Iodine)'
        : 'เมทิลีนบลู (Methylene Blue)';
      metaEl.textContent = `กำลังขยาย: ${mag * 10}x (เลนส์ใกล้ตา 10x × เลนส์ใกล้วัตถุ ${mag}x) | สีย้อม: ${stainName}`;
    }

    if (focusBadge) {
      const focusError = Math.abs(this.microStation.focusValue - 50);
      const isSharp = focusError < 3;
      const focusText = isSharp
        ? ':check: โฟกัสคมชัดสมบูรณ์'
        : focusError < 8
        ? ':bolt: ใกล้โฟกัสแล้ว'
        : ':warn: ภาพเบลอ (หมุนปรับโฟกัส)';
      setLabel(focusBadge, focusText);
      focusBadge.classList.toggle('blur', !isSharp);

      const needle = document.getElementById('eye-focus-meter-needle');
      if (needle) {
        needle.style.left = `${Math.max(0, Math.min(100, this.microStation.focusValue))}%`;
        needle.style.background = isSharp ? '#10b981' : '#f59e0b';
      }
    }
  }

  initUI() {
    // 0. Room switcher (desktop / touch; VR uses the 3D door panels)
    const roomBtn = document.getElementById('room-switch-btn');
    roomBtn?.addEventListener('click', () => {
      this.switchRoom(this.activeRoom === 'lab' ? 'classroom' : 'lab');
    });
    this.updateRoomUI();

    // 1. Step Back Button in Ocular View
    const stepBackBtn = document.getElementById('ocular-step-back-btn');
    if (stepBackBtn) {
      stepBackBtn.addEventListener('click', () => {
        this.toggleEyepieceView(false);
      });
    }

    // 2. Audio Toggle
    const audioBtn = document.getElementById('audio-toggle-btn');
    const audioIcon = document.getElementById('audio-icon');
    if (audioBtn) {
      audioBtn.addEventListener('click', () => {
        sound.isMuted = !sound.isMuted;
        if (audioIcon) audioIcon.setAttribute('href', sound.isMuted ? '#ic-mute' : '#ic-volume');
        audioBtn.style.color = sound.isMuted ? '#ef4444' : '#e2e8f0';
      });
    }

    // 3. Touch D-Pad Walking for mobile
    const bindTouch = (btnId, keyName) => {
      const el = document.getElementById(btnId);
      if (!el) return;
      const start = e => { e.preventDefault(); this.keys[keyName] = true; };
      const end = e => { e.preventDefault(); this.keys[keyName] = false; };
      el.addEventListener('pointerdown', start);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointerleave', end);
      el.addEventListener('pointercancel', end);
    };

    bindTouch('btn-forward', 'forward');
    bindTouch('btn-backward', 'backward');
    bindTouch('btn-left', 'left');
    bindTouch('btn-right', 'right');

    // 4. Lab Notebook Modal
    this.initLabNotebookUI();

    // 5. Quiz Modal
    this.initQuizSystem();

    // 6. Eyepiece Optical Controls
    this.initEyepieceOpticalControls();

    // 7. AI Assistant Dialogue Panel
    this.initAIAssistantUI();
  }

  initAIAssistantUI() {
    const panel = document.getElementById('ai-dialogue-panel');
    const closeBtn = document.getElementById('close-ai-btn');
    const replyBox = document.getElementById('ai-reply-box');
    const form = document.getElementById('ai-question-form');
    const input = document.getElementById('ai-question-input');

    closeBtn?.addEventListener('click', () => {
      panel?.classList.add('hidden');
    });

    const handleQuestion = text => {
      if (!text.trim()) return;
      this.camera.getWorldPosition(this._playerWorldPos);
      const reply = this.aiAvatar.ask(text, this._playerWorldPos, labQuest);
      if (replyBox) replyBox.textContent = reply;
    };

    document.querySelectorAll('.ai-chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        handleQuestion(btn.dataset.q || btn.textContent);
      });
    });

    form?.addEventListener('submit', e => {
      e.preventDefault();
      if (!input) return;
      const q = input.value;
      input.value = '';
      handleQuestion(q);
    });
  }

  initEyepieceOpticalControls() {
    // Stage Dragging on Eyepiece Canvas
    const oCanvas = document.getElementById('eyepiece-canvas');
    if (oCanvas) {
      let isDragging = false;
      let lastX = 0, lastY = 0;

      oCanvas.addEventListener('pointerdown', e => {
        isDragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
      });

      window.addEventListener('pointermove', e => {
        if (!isDragging || !this.isLookingThroughEyepiece) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        this.microStation.panStage(dx * 1.5, dy * 1.5);
      });

      window.addEventListener('pointerup', () => { isDragging = false; });
      window.addEventListener('pointercancel', () => { isDragging = false; });

      // Mouse Wheel for Fine Focus
      oCanvas.addEventListener('wheel', e => {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -2 : 2;
        this.microStation.adjustFocus(delta);
        const slider = document.getElementById('eye-focus-slider');
        if (slider) slider.value = this.microStation.focusValue;
      }, { passive: false });
    }

    // Pan Buttons
    const panStep = 25;
    document.getElementById('eye-pan-up')?.addEventListener('click', () => this.microStation.panStage(0, -panStep));
    document.getElementById('eye-pan-down')?.addEventListener('click', () => this.microStation.panStage(0, panStep));
    document.getElementById('eye-pan-left')?.addEventListener('click', () => this.microStation.panStage(-panStep, 0));
    document.getElementById('eye-pan-right')?.addEventListener('click', () => this.microStation.panStage(panStep, 0));

    // Objective Buttons in Ocular Dock
    document.querySelectorAll('.mag-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetMag = parseInt(btn.dataset.mag);
        while (this.microStation.currentObjective !== targetMag) {
          this.microStation.cycleObjective();
        }
        this.syncEyepieceControls();
        if (targetMag >= 40) labQuest.completeTask('magnify');
      });
    });

    // Focus Buttons & Slider in Ocular Dock
    document.getElementById('focus-coarse-minus')?.addEventListener('click', () => {
      this.microStation.adjustFocus(-10);
      this.syncEyepieceControls();
    });
    document.getElementById('focus-coarse-plus')?.addEventListener('click', () => {
      this.microStation.adjustFocus(10);
      this.syncEyepieceControls();
    });
    document.getElementById('focus-fine-minus')?.addEventListener('click', () => {
      this.microStation.adjustFocus(-2);
      this.syncEyepieceControls();
    });
    document.getElementById('focus-fine-plus')?.addEventListener('click', () => {
      this.microStation.adjustFocus(2);
      this.syncEyepieceControls();
    });

    const eyeFocusSlider = document.getElementById('eye-focus-slider');
    if (eyeFocusSlider) {
      eyeFocusSlider.addEventListener('input', e => {
        this.microStation.focusValue = parseFloat(e.target.value);
        this.microStation.updateMicroscopeDisplay();
      });
    }

    // Micrometer Toggle
    const microBtn = document.getElementById('toggle-micrometer-btn');
    if (microBtn) {
      microBtn.addEventListener('click', () => {
        const on = this.microStation.toggleMicrometer();
        setLabel(microBtn, `:ruler: ไมโครมิเตอร์: ${on ? 'เปิด' : 'ปิด'}`);
        microBtn.classList.toggle('active', on);
      });
    }

    // Diaphragm Slider
    const diaSlider = document.getElementById('eye-diaphragm-slider');
    if (diaSlider) {
      diaSlider.addEventListener('input', e => {
        this.microStation.setDiaphragm(parseFloat(e.target.value));
      });
    }

    // Specimen & Stain quick pills in Microscope Layout
    document.querySelectorAll('.specimen-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        this.microStation.setSpecimen(btn.dataset.specimen);
        labQuest.completeTask('slide');
        this.syncEyepieceControls();
      });
    });

    document.querySelectorAll('.stain-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        this.microStation.applyStain(btn.dataset.stain);
        if (btn.dataset.stain !== 'none') labQuest.completeTask('stain');
        this.syncEyepieceControls();
      });
    });

    // Snap Photo to Lab Notebook
    const snapBtn = document.getElementById('ocular-snap-btn');
    if (snapBtn) {
      snapBtn.addEventListener('click', () => {
        this.recordMicroscopeObservation();
        setLabel(snapBtn, ':check: บันทึกภาพแล้ว!');
        setTimeout(() => { setLabel(snapBtn, ':camera: บันทึกภาพลงสมุด'); }, 1500);
      });
    }
  }

  syncEyepieceControls() {
    const slider = document.getElementById('eye-focus-slider');
    if (slider) slider.value = this.microStation.focusValue;
    document.querySelectorAll('.mag-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.mag, 10) === this.microStation.currentObjective);
    });
    document.querySelectorAll('.specimen-pill').forEach(b => {
      b.classList.toggle('active', b.dataset.specimen === this.microStation.currentSpecimen);
    });
    document.querySelectorAll('.stain-pill').forEach(b => {
      b.classList.toggle('active', b.dataset.stain === this.microStation.currentStain);
    });
  }

  recordMicroscopeObservation() {
    const dataUrl = this.microStation.displayCanvas.toDataURL('image/png');
    const spData = BIOLOGY_DATA.specimens[this.microStation.currentSpecimen];

    this.recordedObservations.push({
      specimenId: this.microStation.currentSpecimen,
      specimenName: spData ? spData.nameTh : this.microStation.currentSpecimen,
      mag: this.microStation.currentObjective * 10,
      stain: this.microStation.currentStain,
      dataUrl: dataUrl,
      timestamp: new Date().toLocaleTimeString('th-TH')
    });

    sound.playAtpSparkle();
    labQuest.completeTask('record');
  }

  initLabNotebookUI() {
    const modal = document.getElementById('lab-notebook-modal');
    const openBtns = [document.getElementById('open-notebook-btn'), document.getElementById('ocular-notebook-btn')];
    const closeBtn = document.getElementById('close-notebook-btn');

    openBtns.forEach(btn => {
      btn?.addEventListener('click', () => {
        if (document.pointerLockElement) document.exitPointerLock();
        this.renderLabNotebook();
        modal?.classList.remove('hidden');
      });
    });

    closeBtn?.addEventListener('click', () => {
      modal?.classList.add('hidden');
    });
  }

  renderLabNotebook() {
    const body = document.getElementById('notebook-body');
    if (!body) return;

    if (this.recordedObservations.length === 0) {
      body.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #94a3b8;">
          <div style="font-size: 3rem; margin-bottom: 12px;">${icon('microscope')}</div>
          <div style="font-size: 1.1rem; color: #ffffff; margin-bottom: 8px;">ยังไม่มีภาพบันทึกผลการทดลอง</div>
          <div>เมื่อเดินไปที่โต๊ะกล้องจุลทรรศน์แล้วก้มส่องกล้อง ให้กดปุ่ม <strong>"${icon('camera')} บันทึกภาพลงสมุด"</strong> เพื่อเก็บภาพถ่ายเซลล์ลงในสมุดรายงาน</div>
        </div>
      `;
      return;
    }

    let html = `
      <div style="margin-bottom: 16px; color: #38bdf8; font-weight: bold;">
        ${icon('chart')} ตารางบันทึกผลการส่องกล้องจุลทรรศน์ (${this.recordedObservations.length} ตัวอย่าง):
      </div>
      <div class="obs-grid">
    `;

    this.recordedObservations.forEach(obs => {
      const stainName = obs.stain === 'none' ? 'ไม่ย้อมสี' : obs.stain === 'iodine' ? 'สารละลายไอโอดีน' : 'เมทิลีนบลู';
      html += `
        <div class="obs-card">
          <img src="${obs.dataUrl}" class="obs-img" alt="${obs.specimenName}">
          <div style="margin-top: 8px; font-weight: 700; color: #38bdf8; font-size: 0.95rem;">${obs.specimenName}</div>
          <div style="font-size: 0.8rem; color: #cbd5e1; margin-top: 4px;">กำลังขยาย: <strong>${obs.mag}x</strong></div>
          <div style="font-size: 0.8rem; color: #94a3b8;">สีย้อม: ${stainName}</div>
          <div style="font-size: 0.75rem; color: #64748b; margin-top: 6px;">บันทึกเวลา: ${obs.timestamp}</div>
        </div>
      `;
    });

    html += `</div>`;
    body.innerHTML = html;
  }

  initQuizSystem() {
    const quizModal = document.getElementById('quiz-modal');
    const quizBtn = document.getElementById('open-quiz-btn');
    const closeBtn = document.getElementById('close-quiz-btn');

    if (quizBtn && quizModal) {
      quizBtn.addEventListener('click', () => {
        if (document.pointerLockElement) document.exitPointerLock();
        quizModal.classList.remove('hidden');
        this.renderQuizQuestion(0, 0);
      });
    }

    if (closeBtn && quizModal) {
      closeBtn.addEventListener('click', () => {
        quizModal.classList.add('hidden');
      });
    }
  }

  renderQuizQuestion(questionIdx, currentScore) {
    const container = document.getElementById('quiz-content');
    if (!container) return;

    if (questionIdx >= BIOLOGY_DATA.quiz.length) {
      container.innerHTML = `
        <div style="text-align: center; padding: 20px;">
          <h2 style="color: #10b981;">${icon('award')} ทดสอบเสร็จสิ้น!</h2>
          <p style="font-size: 20px; color: #ffffff; margin-top: 10px;">คุณได้คะแนน: <strong>${currentScore} / ${BIOLOGY_DATA.quiz.length}</strong></p>
          <p style="color: #94a3b8; margin-top: 8px;">ยอดเยี่ยม! คุณได้ศึกษาและทดลองปฏิบัติการทางชีววิทยาเสมือนจริงเรียบร้อยแล้ว</p>
          <button id="quiz-restart-btn" class="minimal-btn" style="margin: 20px auto 0; background: #0284c7; color: #fff;">ทดสอบอีกครั้ง</button>
        </div>
      `;
      document.getElementById('quiz-restart-btn')?.addEventListener('click', () => {
        this.renderQuizQuestion(0, 0);
      });
      return;
    }

    const q = BIOLOGY_DATA.quiz[questionIdx];
    let html = `
      <div style="margin-bottom: 12px; color: #38bdf8; font-weight: bold;">คำถามข้อที่ ${questionIdx + 1} จาก ${BIOLOGY_DATA.quiz.length}</div>
      <div style="font-size: 17px; color: #ffffff; margin-bottom: 20px; line-height: 1.5;">${q.question}</div>
      <div style="display: flex; flex-direction: column; gap: 10px;">
    `;

    q.options.forEach((opt, idx) => {
      html += `<button class="quiz-option-btn" data-opt="${idx}">${opt}</button>`;
    });

    html += `</div><div id="quiz-feedback" style="margin-top: 15px; font-size: 15px; display: none;"></div>`;
    container.innerHTML = html;

    const feedbackEl = document.getElementById('quiz-feedback');
    container.querySelectorAll('.quiz-option-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const chosen = parseInt(btn.dataset.opt);
        const isCorrect = chosen === q.correctIndex;
        if (isCorrect) sound.playAtpSparkle();
        else sound.playMechanicalKnob();

        container.querySelectorAll('.quiz-option-btn').forEach((b, i) => {
          b.disabled = true;
          if (i === q.correctIndex) b.style.borderColor = '#10b981';
          if (i === chosen && !isCorrect) b.style.borderColor = '#ef4444';
        });

        feedbackEl.style.display = 'block';
        feedbackEl.innerHTML = `
          <div style="color: ${isCorrect ? '#10b981' : '#ef4444'}; font-weight: bold; margin-bottom: 6px;">
            ${isCorrect ? `${icon('check')} ถูกต้อง!` : `${icon('close')} ยังไม่ถูกต้อง`}
          </div>
          <div style="color: #e2e8f0; line-height: 1.4;">${q.explanation}</div>
          <button id="quiz-next-btn" class="minimal-btn" style="margin-top: 14px; width: 100%; justify-content: center; background: #0284c7; color: #fff;">ข้อถัดไป >>></button>
        `;

        document.getElementById('quiz-next-btn')?.addEventListener('click', () => {
          this.renderQuizQuestion(questionIdx + 1, currentScore + (isCorrect ? 1 : 0));
        });
      });
    });
  }

  handleKeyEvent(event, isKeyDown) {
    if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') return;

    const code = event.code;

    // Close open modals first on Escape
    if (isKeyDown && code === 'Escape') {
      const aiPanel = document.getElementById('ai-dialogue-panel');
      const notebookModal = document.getElementById('lab-notebook-modal');
      const quizModal = document.getElementById('quiz-modal');
      if (aiPanel && !aiPanel.classList.contains('hidden')) {
        aiPanel.classList.add('hidden');
        return;
      }
      if (notebookModal && !notebookModal.classList.contains('hidden')) {
        notebookModal.classList.add('hidden');
        return;
      }
      if (quizModal && !quizModal.classList.contains('hidden')) {
        quizModal.classList.add('hidden');
        return;
      }
    }

    // Eyepiece Navigation while looking through the microscope
    if (this.isLookingThroughEyepiece) {
      if (!isKeyDown) return;
      if (code === 'KeyA' || code === 'ArrowLeft') { this.microStation.panStage(-20, 0); return; }
      if (code === 'KeyD' || code === 'ArrowRight') { this.microStation.panStage(20, 0); return; }
      if (code === 'KeyW' || code === 'ArrowUp') { this.microStation.panStage(0, -20); return; }
      if (code === 'KeyS' || code === 'ArrowDown') { this.microStation.panStage(0, 20); return; }
      if (code === 'BracketLeft' || code === 'Minus') {
        this.microStation.adjustFocus(-3);
        this.syncEyepieceControls();
        return;
      }
      if (code === 'BracketRight' || code === 'Equal') {
        this.microStation.adjustFocus(3);
        this.syncEyepieceControls();
        return;
      }
      if (code === 'Escape') { this.toggleEyepieceView(false); return; }
      return;
    }

    // L toggles between the original classroom and the new research lab.
    if (isKeyDown && code === 'KeyL') {
      this.switchRoom(this.activeRoom === 'lab' ? 'classroom' : 'lab');
      return;
    }

    if (code === 'KeyW' || code === 'ArrowUp') this.keys.forward = isKeyDown;
    if (code === 'KeyS' || code === 'ArrowDown') this.keys.backward = isKeyDown;
    if (code === 'KeyA' || code === 'ArrowLeft') this.keys.left = isKeyDown;
    if (code === 'KeyD' || code === 'ArrowRight') this.keys.right = isKeyDown;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.keys.sprint = isKeyDown;
  }

  /** Walkable limits for the currently occupied room. */
  activeRoomBounds() {
    return this.activeRoom === 'lab'
      ? { x: 6.35, z: 5.85 }
      : { x: 7.0, z: 7.0 };
  }

  /** Undo whatever part of a thumbstick step would carry the head into furniture. */
  blockVRWalk(from) {
    const dolly = this.cameraDolly.position;
    const dx = dolly.x - from.x;
    const dz = dolly.z - from.z;
    if (!dx && !dz) return;
    const head = this.camera.getWorldPosition(new THREE.Vector3());
    const x = head.x - dx;
    const z = head.z - dz;
    const step = slide(this.activeRoom, x, z, head.x, head.z);
    dolly.x += step.x - head.x;
    dolly.z += step.z - head.z;
  }

  updateDesktopWalking(delta) {
    if (this.renderer.xr.isPresenting || this.isLookingThroughEyepiece) return;

    const isMoving = this.keys.forward || this.keys.backward || this.keys.left || this.keys.right;
    const speed = (this.keys.sprint ? 4.8 : 2.6) * this.wellness.pace * delta;

    if (isMoving) {
      this.playerEyeHeight = 1.65;
      // Forward direction from head yaw (facing -Z when yaw = 0)
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);

      // Right direction (perpendicular)
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      let moveX = 0;
      let moveZ = 0;

      if (this.keys.forward) { moveX += forwardX; moveZ += forwardZ; }
      if (this.keys.backward) { moveX -= forwardX; moveZ -= forwardZ; }
      if (this.keys.left) { moveX -= rightX; moveZ -= rightZ; }
      if (this.keys.right) { moveX += rightX; moveZ += rightZ; }

      const len = Math.sqrt(moveX * moveX + moveZ * moveZ);
      if (len > 0) {
        moveX = (moveX / len) * speed;
        moveZ = (moveZ / len) * speed;

        const step = slide(this.activeRoom, this.playerPosition.x, this.playerPosition.z,
          this.playerPosition.x + moveX, this.playerPosition.z + moveZ);
        this.playerPosition.x = step.x;
        this.playerPosition.z = step.z;

        // Keep inside the boundaries of the room we are currently in.
        const bounds = this.activeRoomBounds();
        this.playerPosition.x = Math.max(-bounds.x, Math.min(bounds.x, this.playerPosition.x));
        this.playerPosition.z = Math.max(-bounds.z, Math.min(bounds.z, this.playerPosition.z));

        // Human Head Bobbing & Walking Step Simulation
        this.walkCycle += delta * (this.keys.sprint ? 12 : 8.5) * this.wellness.pace;
        const bobY = Math.sin(this.walkCycle) * 0.024;
        const swayX = Math.cos(this.walkCycle * 0.5) * 0.012;
        const rollZ = Math.cos(this.walkCycle * 0.5) * 0.005;

        this.camera.position.set(
          this.playerPosition.x + swayX,
          this.playerEyeHeight + bobY,
          this.playerPosition.z
        );
        this.camera.rotation.z = rollZ;

        // Play footstep sound periodically
        const stepPhase = Math.sin(this.walkCycle);
        if (stepPhase < -0.92 && !this.stepTriggered) {
          sound.playFootstep();
          this.stepTriggered = true;
        } else if (stepPhase > 0) {
          this.stepTriggered = false;
        }
      }
    } else {
      // Natural idle stance
      this.camera.position.set(this.playerPosition.x, this.playerEyeHeight, this.playerPosition.z);
      this.camera.rotation.z = 0;
    }
  }

  updateCrosshairRaycast() {
    if (this.isLookingThroughEyepiece || this.renderer.xr.isPresenting) {
      this.currentHoveredObject = null;
      document.getElementById('action-tooltip')?.classList.add('hidden');
      document.getElementById('crosshair')?.classList.remove('active');
      return;
    }

    this.centerRaycaster.setFromCamera(this.centerScreen, this.camera);
    const hits = this.centerRaycaster.intersectObjects(this.interactiveObjects, true);

    const tooltipEl = document.getElementById('action-tooltip');
    const actionTextEl = document.getElementById('action-text');
    const crosshairEl = document.getElementById('crosshair');

    let found = null;
    for (const hit of hits) {
      // Natural human reaching distance (<= 3.8 meters)
      if (hit.distance <= 3.8) {
        const obj = this.findInteractiveAncestor(hit.object);
        if (obj && obj.userData?.name) {
          found = obj;
          break;
        }
      }
    }

    if (found) {
      this.currentHoveredObject = found;
      if (tooltipEl && actionTextEl) {
        actionTextEl.textContent = found.userData.name;
        tooltipEl.classList.remove('hidden');
      }
      crosshairEl?.classList.add('active');
    } else {
      this.currentHoveredObject = null;
      tooltipEl?.classList.add('hidden');
      crosshairEl?.classList.remove('active');
    }
  }

  animate(timeMs) {
    // Initial static shadow bake
    setTimeout(() => {
      if (this.renderer && this.renderer.shadowMap) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }, 250);

    let lastRaycastCheck = 0;

    this.renderer.setAnimationLoop(() => {
      const time = performance.now() * 0.001;
      const delta = Math.max(0.001, Math.min(0.05, time - this.lastTime));
      this.lastTime = time;

      this.perfHUD?.update(delta);

      const isVR = this.renderer.xr.isPresenting;

      if (!isVR) {
        // Desktop Camera Eyepiece Lean-in / Stand-up Animation
        if (this.cameraAnimation) {
          this.cameraAnimation.progress += delta / this.cameraAnimation.duration;
          const p = Math.min(1.0, this.cameraAnimation.progress);
          const ease = p * p * (3 - 2 * p);

          this.camera.position.lerpVectors(this.cameraAnimation.startPos, this.cameraAnimation.targetPos, ease);
          this.pitch = THREE.MathUtils.lerp(this.cameraAnimation.startPitch, this.cameraAnimation.targetPitch, ease);
          this.yaw = THREE.MathUtils.lerp(this.cameraAnimation.startYaw, this.cameraAnimation.targetYaw, ease);
          this.camera.rotation.y = this.yaw;
          this.camera.rotation.x = this.pitch;
          this.camera.rotation.z = 0;

          if (p >= 1.0) {
            this.cameraAnimation = null;
          }
        }

        // Desktop Walking
        this.updateDesktopWalking(delta);

        // Throttled Desktop Crosshair Raycast (20 FPS instead of 90 FPS to preserve CPU)
        if (time - lastRaycastCheck > 0.05) {
          this.updateCrosshairRaycast();
          lastRaycastCheck = time;
        }
      } else {
        // VR Mode: Oculus Rift 6DoF locomotion and controller interaction
        if (this.microStation.vrOcularMode) {
          this.vrControls.update(delta, this.microStation.vrInteractiveObjects, null);
        } else if (this.vrPanels?.isOpen) {
          this.vrControls.update(delta, this.vrPanels.interactiveObjects, null);
        } else {
          const teleportFloor = this.activeRoom === 'lab'
            ? this.labRoom?.floor
            : this.classroomScene?.floor;
          const from = this.cameraDolly.position.clone();
          this.vrControls.update(delta, this.interactiveObjects, teleportFloor);
          this.blockVRWalk(from);
          // vrControls clamps to the original room; tighten it for the lab.
          if (this.activeRoom === 'lab') {
            const bounds = this.activeRoomBounds();
            this.cameraDolly.position.x = Math.max(-bounds.x, Math.min(bounds.x, this.cameraDolly.position.x));
            this.cameraDolly.position.z = Math.max(-bounds.z, Math.min(bounds.z, this.cameraDolly.position.z));
          }
        }
      }

      // Update Classroom, AI Avatar & Stations
      this.classroomScene.update(time);
      this.labRoom?.update(time, delta);
      this.outdoors.update(time);
      this.microStation.liveView = this.isLookingThroughEyepiece;
      this.microStation.update(time);
      this.burnStation.update(time, delta);
      this.heartStation.update(time, delta);
      this.dnaStation.update(time, delta);
      this.lungStation.update(time, delta);
      this.frogStation.update(time, delta);
      if (this.activeRoom === 'lab') this.labStations.forEach(st => st.update(time, delta));
      this.setupManager.cabinets.update(delta);
      this.handsOn?.update();
      this.looseProps.update(delta);
      this.fire.update(time, delta);
      this.wellness.update(time, delta);
      this.cleanup.update(delta);
      flames.update(time, delta, this.worldVisible && !this.isLookingThroughEyepiece);

      this.camera.getWorldPosition(this._playerWorldPos);
      this.aiAvatar.update(time, delta, this._playerWorldPos);
      // On desktop the mission panel already shows step hints, so the 3D
      // bubble only appears for direct answers.
      this.aiAvatar.bubbleMesh.visible = isVR || this.aiAvatar.replyTimer > 0;
      fx.update(delta, this.camera);
      this.hud?.update(delta);

      // Mirror live specimen projection into eyepiece view canvas (desktop only)
      if (!isVR && this.isLookingThroughEyepiece) {
        this.copyEyepieceView();
        if (Math.abs(this.microStation.focusValue - 50) < 3) {
          labQuest.completeTask('focus');
        }
        if (this.microStation.currentObjective >= 40) {
          labQuest.completeTask('magnify');
        }
      }

      // The eyepiece screen covers the whole room, so drawing it would be wasted
      if (isVR || !document.body.classList.contains('microscope-mode')) {
        if (this.headset) {
          this.prepareHeadsetFrame();
          if (isVR) this.keepHeadsetSmooth(delta);
        } else this.keepSmooth(delta);
        this.renderer.render(this.scene, this.camera);
      }
    });
  }
}

// Start Application on Load (handles both already loaded and pending DOM)
const start = async () => {
  // Better a short wait than the light changing before the player's eyes
  await Promise.race([roomLightFiles.classroom, new Promise(done => setTimeout(done, 4000))]);
  const app = new BioVerseApp();
  if (new URLSearchParams(location.search).has('bake')) app.rebakeLight();
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();

