import * as THREE from 'three';

/**
 * Bounced light, worked out beforehand for each room and stored in a 3D texture.
 *
 * light/<room>.bin holds, for every 12.5 cm block of air, how much light arrives
 * and from where. A pixel needs two texture reads to use it, so shade under the
 * benches, daylight fading across the room and colour bleeding cost next to
 * nothing per frame. roomLightBake.js makes the files: after moving walls, lamps
 * or large furniture, open the page with ?bake=1 and save what it downloads.
 */

export const CELL = 0.125;
export const BRIGHTEST = 9; // stored as 255

const emptyVolume = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1);
emptyVolume.needsUpdate = true;

const uniforms = {
  giVolume: { value: emptyVolume },
  giMin: { value: new THREE.Vector3() },
  giCells: { value: new THREE.Vector3(1, 1, 1) },
  giBoxMin: { value: new THREE.Vector3() },
  giBoxMax: { value: new THREE.Vector3() },
  giProbe: { value: new THREE.Vector3() },
  giRef: { value: 1 },
  giOn: { value: 0 }
};

/** Give a material's shader the room light. Call it from any custom `onBeforeCompile`. */
export function bindRoomLight(shader) {
  Object.assign(shader.uniforms, uniforms);
}

/** Teach every standard material to use the room light. Call before anything is drawn. */
export function installRoomLight() {
  const chunk = THREE.ShaderChunk;
  if (chunk.envmap_physical_pars_fragment.includes('giVolume')) return;

  chunk.envmap_physical_pars_fragment = `
    uniform highp sampler3D giVolume;
    uniform vec3 giMin, giCells, giBoxMin, giBoxMax, giProbe;
    uniform float giRef, giOn;
    vec3 giWorld() { return cameraPosition - vViewPosition * mat3( viewMatrix ); }
    float giInside( const in vec3 p ) {
      vec3 d = max( giBoxMin - p, p - giBoxMax );
      return giOn * ( 1.0 - smoothstep( 0.2, 0.4, max( d.x, max( d.y, d.z ) ) ) );
    }
    // rgb: light arriving from all round, w: brightness relative to the room's middle
    vec4 giIrradiance( const in vec3 p, const in vec3 facing, const in vec3 n ) {
      vec3 c = ( p + facing * 0.115 - giMin ) / ${CELL};
      c = clamp( c, vec3( 0.5 ), giCells - 0.5 );
      vec3 size = giCells * vec3( 1.0, 2.0, 1.0 );
      vec4 a = texture( giVolume, c / size );
      vec4 b = texture( giVolume, ( c + vec3( 0.0, giCells.y, 0.0 ) ) / size );
      a.rgb /= max( a.a, 1e-3 );
      a.rgb *= a.rgb * ${BRIGHTEST.toFixed(1)};
      b.rgb = b.rgb / max( b.a, 1e-3 ) * 4.0 - 2.0;
      float lum = max( dot( a.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 );
      return vec4( a.rgb * max( 1.0 + dot( b.rgb, n ), 0.12 ), lum / giRef );
    }
  ` + chunk.envmap_physical_pars_fragment.replace(
    'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', `
      reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
      // Reflections line up with the real walls, instead of sitting infinitely far away
      vec3 giAt = giWorld();
      float giIn = giInside( giAt );
      if ( giIn > 0.0 ) {
        vec3 giFar = max( ( giBoxMax - giAt ) / reflectVec, ( giBoxMin - giAt ) / reflectVec );
        vec3 giHit = giAt + reflectVec * max( min( giFar.x, min( giFar.y, giFar.z ) ), 0.05 ) - giProbe;
        reflectVec = normalize( mix( reflectVec, normalize( giHit ), giIn ) );
      }`);

  chunk.lights_fragment_maps += `
    #if defined( STANDARD ) && defined( RE_IndirectDiffuse )
    {
      vec3 giP = giWorld();
      float giK = giInside( giP );
      if ( giK > 0.0 ) {
        vec4 giE = giIrradiance( giP, inverseTransformDirection( nonPerturbedNormal, viewMatrix ), inverseTransformDirection( geometryNormal, viewMatrix ) );
        irradiance = mix( irradiance, giE.rgb, giK );
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
          iblIrradiance *= 1.0 - giK;
          // A mirror image of the bright room makes no sense in the dark under a bench
          float giShade = mix( 1.0, clamp( pow( giE.w, 0.7 ), 0.08, 1.1 ), giK );
          radiance *= giShade;
          #ifdef USE_CLEARCOAT
            clearcoatRadiance *= giShade;
          #endif
        #endif
      }
    }
    #endif`;

  // Shadows on a headset (BasicShadowMap): four reads with soft edges, where the usual filters take 9 to 17
  chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment.replace(
    'shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );', `
      vec2 at = shadowCoord.xy * shadowMapSize - 0.5;
      vec2 f = smoothstep( 0.0, 1.0, fract( at ) );
      vec2 one = 1.0 / shadowMapSize;
      vec2 uv = ( floor( at ) + 0.5 ) * one;
      shadow = mix(
        mix( texture2DCompare( shadowMap, uv, shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( one.x, 0.0 ), shadowCoord.z ), f.x ),
        mix( texture2DCompare( shadowMap, uv + vec2( 0.0, one.y ), shadowCoord.z ), texture2DCompare( shadowMap, uv + one, shadowCoord.z ), f.x ), f.y );`);

  THREE.Material.prototype.onBeforeCompile = bindRoomLight;
}

/** Show the light of one baked room, or none (eyepiece and cell views). */
export function useRoomLight(baked) {
  uniforms.giOn.value = baked ? 1 : 0;
  if (!baked) return;
  uniforms.giVolume.value = baked.texture;
  uniforms.giMin.value.copy(baked.min);
  uniforms.giCells.value.copy(baked.cells);
  uniforms.giBoxMin.value.copy(baked.box.min);
  uniforms.giBoxMax.value.copy(baked.box.max);
  uniforms.giProbe.value.copy(baked.probe);
  uniforms.giRef.value = baked.reference;
}

/** The grid of blocks covering a room. */
export function roomGrid(box) {
  const size = box.max.clone().sub(box.min);
  return {
    min: box.min.clone().subScalar(CELL / 2),
    cells: new THREE.Vector3(...size.toArray().map(v => Math.floor(v / CELL + 0.5) + 1))
  };
}

/** Fetch a room's light. Resolves to the raw bytes, or null when there is no file. */
export async function fetchRoomLight(room) {
  try {
    const reply = await fetch(`light/${room}.bin`);
    if (!reply.ok) return null;
    const plain = reply.body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(plain).arrayBuffer());
  } catch (err) {
    console.warn('[realism] room light unavailable, using plain lighting', err);
    return null;
  }
}

/** Turn the bytes into something `useRoomLight` can show. */
export function unpackRoomLight(bytes, { box, sky, probe }) {
  const { min, cells } = roomGrid(box);
  if (bytes?.length !== cells.x * cells.y * 2 * cells.z * 4) return null; // room changed size since
  const texture = new THREE.Data3DTexture(bytes, cells.x, cells.y * 2, cells.z);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, min, cells, box, probe, reference: sky.reference };
}
