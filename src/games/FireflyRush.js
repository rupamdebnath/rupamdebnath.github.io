import * as THREE from 'three';
import { createGlow, Sparks, formatTime } from './effects.js';

const ROUND_SECONDS = 60;
const TRAIL_COUNT = 7;
const TRAIL_LENGTH = 5;
const TRAIL_SPACING = 1.7;
const CATCH_RADIUS = 1.15;
const CHAIN_SECONDS = 2.6;
const CATCHES_PER_LEVEL = 5;
const MAX_MULTIPLIER = 5;
const TRAIL_BONUS_SECONDS = 2;
const WISP_COUNT = 3;
const WISP_PENALTY_SECONDS = 4;
const GOLD = '#ffd24a';
const WISP = '#b04dff';

export default class FireflyRush {
    static info = {
        id: 'fireflies',
        title: 'Firefly Rush',
        tagline: 'Race through the forest and chain glowing trails before time runs out.',
        goal: 'Catch fireflies for 60 seconds. Keep the chain going to multiply your score, finish a whole trail for 2 extra seconds, and stay away from the purple wisps.',
        controls: [
            ['W A S D or arrows', 'Joystick', 'Run and turn'],
            ['Radar', 'Radar', 'Gold is fireflies, purple is danger']
        ],
        medals: [50, 130, 240],
        color: GOLD,
        touch: 'joystick',
        radar: true
    };

    constructor({ scene, player, collision, hud, sfx, finish }) {
        Object.assign(this, { scene, player, collision, hud, sfx, finish });
        this.group = new THREE.Group();
        scene.add(this.group);
        this.sparks = new Sparks(scene);

        this.time = ROUND_SECONDS;
        this.clock = 0;
        this.score = 0;
        this.caught = 0;
        this.chain = 0;
        this.bestChain = 0;
        this.chainTimer = 0;
        this.penaltyCooldown = 0;

        player.teleport(0, 15, Math.PI);
        player.alwaysRun = true;

        this.trails = Array.from({ length: TRAIL_COUNT }, () => ({
            flies: Array.from({ length: TRAIL_LENGTH }, () => {
                const sprite = createGlow(GOLD, 0.9);
                this.group.add(sprite);
                return { sprite, active: false, phase: Math.random() * 10 };
            })
        }));
        // The first trail starts right in front of the player to show what to do.
        this.layTrail(this.trails[0], { x: 0, z: 11, heading: Math.PI });
        this.trails.slice(1).forEach((trail) => this.layTrail(trail));

        this.wisps = Array.from({ length: WISP_COUNT }, () => {
            const sprite = createGlow(WISP, 1.8);
            const { x, z } = this.findSpot(1, 14);
            sprite.position.set(x, 0.8, z);
            this.group.add(sprite);
            return { sprite, phase: Math.random() * 10 };
        });
        this.showStats();
    }

    get multiplier() {
        return Math.min(MAX_MULTIPLIER, 1 + Math.floor(this.chain / CATCHES_PER_LEVEL));
    }

    findSpot(radius, distanceFromPlayer) {
        const limit = this.collision.boundaryRadius - 2; // isFree also keeps them away from the pond
        for (let attempt = 0; attempt < 80; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            const distance = Math.sqrt(Math.random()) * limit;
            const x = Math.sin(angle) * distance;
            const z = Math.cos(angle) * distance;
            const gap = Math.hypot(x - this.player.position.x, z - this.player.position.z);
            if (gap >= distanceFromPlayer && this.collision.isFree(x, z, radius)) {
                return { x, z };
            }
        }
        return { x: 0, z: 30 };
    }

    // A gentle curve of fireflies whose every step is reachable.
    layTrail(trail, start = null) {
        let points = [];
        for (let attempt = 0; attempt < 40 && points.length < TRAIL_LENGTH; attempt++) {
            const origin = start || { ...this.findSpot(0.8, 9), heading: Math.random() * Math.PI * 2 };
            const bend = start ? 0 : (Math.random() - 0.5) * 0.7;
            let { x, z, heading } = origin;
            points = [];
            while (points.length < TRAIL_LENGTH && (start || this.collision.isFree(x, z, 0.7))) {
                points.push({ x, z });
                heading += bend;
                x += Math.sin(heading) * TRAIL_SPACING;
                z += Math.cos(heading) * TRAIL_SPACING;
            }
        }
        trail.flies.forEach((fly, i) => {
            const point = points[i];
            fly.active = !!point;
            fly.sprite.visible = fly.active;
            if (point) {
                fly.sprite.position.set(point.x, 0.75, point.z);
            }
        });
    }

    update(deltaTime) {
        this.clock += deltaTime;
        this.time -= deltaTime;
        this.chainTimer -= deltaTime;
        this.penaltyCooldown -= deltaTime;
        if (this.chainTimer <= 0) {
            this.chain = 0;
        }

        this.trails.forEach((trail) => this.updateTrail(trail));
        this.wisps.forEach((wisp) => this.updateWisp(wisp, deltaTime));
        this.sparks.update(deltaTime);
        this.showStats();

        if (this.time <= 0) {
            this.finish(this.score, [
                ['Fireflies caught', this.caught],
                ['Longest chain', this.bestChain]
            ], 'Time is up');
        }
    }

    updateTrail(trail) {
        const { x, z } = this.player.position;
        trail.flies.forEach((fly) => {
            if (!fly.active) {
                return;
            }
            const { position, scale } = fly.sprite;
            position.y = 0.75 + Math.sin(this.clock * 3 + fly.phase) * 0.15;
            scale.setScalar(0.85 + Math.sin(this.clock * 6 + fly.phase) * 0.12);
            if (Math.hypot(position.x - x, position.z - z) < CATCH_RADIUS) {
                this.catchFly(fly);
            }
        });

        if (trail.flies.every((fly) => !fly.active)) {
            this.time += TRAIL_BONUS_SECONDS;
            this.hud.pop(`Trail complete, +${TRAIL_BONUS_SECONDS}s`);
            this.sfx.bonus();
            this.layTrail(trail);
        }
    }

    catchFly(fly) {
        fly.active = false;
        fly.sprite.visible = false;
        this.sparks.burst(fly.sprite.position, GOLD);

        const before = this.multiplier;
        this.score += before;
        this.caught += 1;
        this.chain += 1;
        this.bestChain = Math.max(this.bestChain, this.chain);
        this.chainTimer = CHAIN_SECONDS;
        this.sfx.collect(this.chain - 1);
        if (this.multiplier > before) {
            this.hud.pop(`Score x${this.multiplier}`, 'special');
        }
    }

    updateWisp(wisp, deltaTime) {
        const { position, scale } = wisp.sprite;
        const { x, z } = this.player.position;
        const distance = Math.hypot(x - position.x, z - position.z);
        const progress = Math.min(1, this.clock / ROUND_SECONDS);
        const speed = 2 + progress * 2;

        // They wander, and give chase once the player comes close.
        const wander = this.clock * 0.5 + wisp.phase;
        const chase = distance < 11 ? 1 : 0.25;
        const directionX = ((x - position.x) / (distance || 1)) * chase + Math.sin(wander * 1.7) * 0.6;
        const directionZ = ((z - position.z) / (distance || 1)) * chase + Math.cos(wander) * 0.6;
        position.x += directionX * speed * deltaTime;
        position.z += directionZ * speed * deltaTime;
        this.collision.resolve(position, 0.5, { isPlayer: false });
        scale.setScalar(1.8 + Math.sin(this.clock * 8 + wisp.phase) * 0.25);

        if (distance < 1 && this.penaltyCooldown <= 0) {
            this.penaltyCooldown = 1.5;
            this.time -= WISP_PENALTY_SECONDS;
            this.chain = 0;
            this.sparks.burst(position, WISP, 20, 4);
            this.sfx.hurt();
            this.hud.pop(`Wisp! -${WISP_PENALTY_SECONDS}s`, 'bad');
            const spot = this.findSpot(1, 16);
            position.set(spot.x, 0.8, spot.z);
        }
    }

    showStats() {
        this.hud.setStats([
            ['Score', this.score],
            ['Time', formatTime(this.time), this.time < 10],
            ['Multiplier', `x${this.multiplier}`]
        ]);
        this.hud.drawRadar(this.player.model, [
            ...this.trails.flatMap((trail) => trail.flies)
                .filter((fly) => fly.active)
                .map((fly) => ({ x: fly.sprite.position.x, z: fly.sprite.position.z, color: GOLD, size: 2 })),
            ...this.wisps.map(({ sprite }) => ({ x: sprite.position.x, z: sprite.position.z, color: WISP, size: 4 }))
        ], 26, this.collision.boundaryRadius);
    }

    dispose() {
        this.group.traverse((child) => child.material?.dispose());
        this.group.removeFromParent();
        this.sparks.dispose();
    }
}
