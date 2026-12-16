import * as THREE from 'three';

const DURATION = 0.8;
const FRAMES = 16;

// Degrees around the fox's side-to-side axis. swing is the paddle stroke, base bends the leg forward (+) or
// back (-), phase shifts it within the stroke. Diagonal legs move together, like a real dog paddle.
const LEGS = [
    { bone: 'b_RightUpperArm_06', base: -38, swing: 34, phase: 0 },
    { bone: 'b_RightForeArm_07', base: 30, swing: 34, phase: 0.25 },
    { bone: 'b_LeftUpperArm_09', base: -38, swing: 34, phase: 0.5 },
    { bone: 'b_LeftForeArm_010', base: 30, swing: 34, phase: 0.75 },
    { bone: 'b_RightLeg01_019', base: 24, swing: 30, phase: 0.5 },
    { bone: 'b_RightLeg02_020', base: 14, swing: 26, phase: 0.75 },
    { bone: 'b_LeftLeg01_015', base: 24, swing: 30, phase: 0 },
    { bone: 'b_LeftLeg02_016', base: 14, swing: 26, phase: 0.25 }
];
const SIDE = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

// The model has no swimming animation, so this builds one from the first frame of its walk.
export default function createSwimClip(model, walkClip) {
    const pose = new THREE.AnimationMixer(model);
    pose.clipAction(walkClip).play();
    pose.setTime(0);
    const savedRotation = model.quaternion.clone();
    model.quaternion.identity();
    model.updateMatrixWorld(true);

    const times = Array.from({ length: FRAMES + 1 }, (_, i) => (i / FRAMES) * DURATION);

    // rotate(phase) returns the extra rotation in model space for a moment in the stroke (0..1)
    const createTrack = (name, rotate) => {
        const bone = model.getObjectByName(name);
        const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        const toLocal = parent.clone().invert();
        const rest = bone.quaternion.clone();
        const values = times.flatMap((time) => toLocal.clone()
            .multiply(rotate(time / DURATION))
            .multiply(parent)
            .multiply(rest)
            .toArray());
        return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values);
    };
    const turn = (axis, degrees) => new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(degrees));
    const wave = (time, phase = 0) => Math.sin((time + phase) * Math.PI * 2);

    const tracks = [
        ...LEGS.map(({ bone, base, swing, phase }) => createTrack(bone, (time) => turn(SIDE, base + wave(time, phase) * swing))),
        // Chin up, rear low, tail trailing behind on the surface
        createTrack('b_Spine02_03', (time) => turn(SIDE, -5 + wave(time * 2) * 1.5)),
        createTrack('b_Neck_04', (time) => turn(SIDE, -16 + wave(time * 2, 0.2) * 2)),
        createTrack('b_Head_05', (time) => turn(SIDE, 12 - wave(time * 2, 0.2) * 2)),
        createTrack('b_Tail01_012', (time) => turn(UP, wave(time) * 14).multiply(turn(SIDE, 10))),
        createTrack('b_Tail02_013', (time) => turn(UP, wave(time, -0.12) * 16)),
        createTrack('b_Tail03_014', (time) => turn(UP, wave(time, -0.24) * 18))
    ];

    // Bones the stroke leaves alone keep the walk's first frame, otherwise they would fall back to the bind pose.
    const animated = new Set(tracks.map(({ name }) => name));
    walkClip.tracks.filter(({ name }) => !animated.has(name)).forEach((track) => {
        const size = track.getValueSize();
        tracks.push(new track.constructor(track.name, [0], Array.from(track.values.slice(0, size))));
    });

    pose.stopAllAction();
    pose.uncacheRoot(model);
    model.quaternion.copy(savedRotation);
    return new THREE.AnimationClip('Swim', DURATION, tracks);
}
