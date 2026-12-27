/*
 * Keeps the player out of the furniture. Each obstacle is its footprint on the
 * floor, [minX, maxX, minZ, maxZ] in metres; the player is a circle around the head.
 */
const RADIUS = 0.22;

const around = (x, z, halfX, halfZ) => [x - halfX, x + halfX, z - halfZ, z + halfZ];

// A school bench
const pod = (x, z) => around(x, z, 1.22, 0.56);

export const OBSTACLES = {
  classroom: [
    ...[-2.4, 1.8, 5.2].flatMap(z => [pod(-2.2, z), pod(2.2, z)]),
    [-3.42, -1.78, -6.22, -5.38], // teacher's desk
    around(0.35, -4.3, 0.3, 0.25), // Dr. Bio
    [1.23, 3.57, -6.17, -5.03], // supply bench
    [7.0, 7.5, -0.33, 0.53], // frog tank
    [6.94, 7.5, -1.81, -0.99], // specimen fridge
    [6.94, 7.5, 1.25, 2.75], // hand-washing sink
    [-6.66, -5.14, 6.76, 7.24], // waste bins
    [5.95, 6.45, -6.45, -5.95], // skeleton
    [6.92, 7.5, -4.76, -2.24], // wall cabinet
    [6.55, 7.5, 3.77, 6.0], // tall cabinet by the back door
    [5.65, 6.8, 6.9, 7.5] // fire extinguisher
  ],
  lab: [
    [-4.25, -0.75, -0.5, 0.9], // island bench 1
    [0.75, 4.25, -0.5, 0.9], // island bench 2
    [-6.5, -5.4, -2.35, 1.35], // sink bench
    [-6.35, 6.35, 5.42, 6.5], // back counter and the equipment along it
    [3.15, 5.85, 4.75, 5.95], // fume hood
    [-6.0, -4.2, 4.85, 5.95], // biosafety cabinet
    [-7.0, -6.4, -3.62, -2.78], // fridge
    [-7.0, -6.5, 3.25, 3.95], // eyewash
    [6.45, 7.0, 3.95, 4.45], // extinguisher bracket
    [-6.35, -5.05, 3.0, 3.4] // waste bins
  ]
};

// Things that can be carried off (the gas cylinder), by the object itself
const movable = { classroom: new Map(), lab: new Map() };

/** Say where a movable thing stands, or null while it is out of the way. */
export function setObstacle(room, key, box) {
  if (box) movable[room].set(key, box);
  else movable[room].delete(key);
}

const inRoom = room => [...(OBSTACLES[room] || []), ...(movable[room]?.values() || [])];

/** How far inside the obstacle's keep-out zone a point is; negative when clear. */
const depth = ([x0, x1, z0, z1], x, z) => Math.min(x - x0, x1 - x, z - z0, z1 - z) + RADIUS;

// Only moves that go further in are refused, so someone who ends up inside
// (a jump from the panel, stepping around a real room) can always walk out.
const allowed = (list, fromX, fromZ, x, z) =>
  list.every(o => depth(o, x, z) <= 0 || depth(o, x, z) <= depth(o, fromX, fromZ) + 1e-9);

/** Where a step ends up, sliding along whatever it bumps into. */
export function slide(room, fromX, fromZ, toX, toZ) {
  const list = inRoom(room);
  const x = allowed(list, fromX, fromZ, toX, fromZ) ? toX : fromX;
  const z = allowed(list, x, fromZ, x, toZ) ? toZ : fromZ;
  return { x, z };
}

export const isBlocked = (room, x, z) => inRoom(room).some(o => depth(o, x, z) > 0);
