import * as THREE from 'three';

export default class FireHandler {
	constructor(scene) {
		this.scene = scene;
		this.effects = [];
		this.flameTexture = this.createFlameTexture();
	}

	createFlameTexture() {
		const size = 128;
		const canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;

		const context = canvas.getContext('2d');
		const gradient = context.createRadialGradient(
			size * 0.5,
			size * 0.65,
			size * 0.05,
			size * 0.5,
			size * 0.5,
			size * 0.5
		);

		gradient.addColorStop(0.0, 'rgba(255, 252, 220, 1)');
		gradient.addColorStop(0.25, 'rgba(255, 195, 95, 0.95)');
		gradient.addColorStop(0.55, 'rgba(255, 110, 20, 0.75)');
		gradient.addColorStop(1.0, 'rgba(255, 40, 0, 0)');

		context.fillStyle = gradient;
		context.fillRect(0, 0, size, size);

		const texture = new THREE.CanvasTexture(canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		return texture;
	}

	createFlameSprite(baseScale, yOffset) {
		const material = new THREE.SpriteMaterial({
			map: this.flameTexture,
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending
		});

		const sprite = new THREE.Sprite(material);
		sprite.scale.set(baseScale, baseScale * 1.6, 1);
		sprite.position.set(0, yOffset, 0);
		return sprite;
	}

	attachToCampfire(model, options = {}) {
		model.updateWorldMatrix(true, true);

		const bounds = new THREE.Box3().setFromObject(model);
		const center = new THREE.Vector3();
		const size = new THREE.Vector3();
		bounds.getCenter(center);
		bounds.getSize(size);

		const flameGroup = new THREE.Group();
		const baseScale = options.baseScale ?? Math.max(size.y * 0.2, 0.18);
		const flameA = this.createFlameSprite(baseScale, baseScale * 0.35);
		const flameB = this.createFlameSprite(baseScale * 0.75, baseScale * 0.55);
		const flameC = this.createFlameSprite(baseScale * 0.55, baseScale * 0.8);
		flameGroup.add(flameA, flameB, flameC);

		const fireLight = new THREE.PointLight('#ff7d2f', options.lightIntensity ?? 2, options.lightDistance ?? 8, 2);
		fireLight.castShadow = true;
		fireLight.shadow.mapSize.set(256, 256);
		fireLight.position.set(0, baseScale * 0.7, 0);
		flameGroup.add(fireLight);

		const worldOffset = options.worldOffset || new THREE.Vector3(0, size.y * 0.1, 0);
		const worldPosition = new THREE.Vector3(center.x, bounds.min.y + size.y * 0.42, center.z).add(worldOffset);

		flameGroup.position.copy(worldPosition);
		this.scene.add(flameGroup);
		model.attach(flameGroup);

		this.effects.push({
			model,
			flameGroup,
			flames: [flameA, flameB, flameC],
			light: fireLight,
			baseScale,
			baseLightIntensity: fireLight.intensity,
			seed: Math.random() * 1000
		});

		return flameGroup;
	}

	update(elapsedTimeSeconds) {
		this.effects.forEach((effect) => {
			const t = elapsedTimeSeconds + effect.seed;
			const pulseA = Math.sin(t * 9.5);
			const pulseB = Math.sin(t * 13.2);

			effect.flames[0].scale.x = effect.baseScale * (1 + pulseA * 0.08);
			effect.flames[0].scale.y = effect.baseScale * 1.6 * (1 + pulseB * 0.1);
			effect.flames[1].scale.x = effect.baseScale * 0.75 * (1 + pulseB * 0.1);
			effect.flames[1].scale.y = effect.baseScale * 1.2 * (1 + pulseA * 0.09);
			effect.flames[2].scale.x = effect.baseScale * 0.55 * (1 + pulseA * 0.06);
			effect.flames[2].scale.y = effect.baseScale * 0.9 * (1 + pulseB * 0.08);

			effect.flames[0].position.y = effect.baseScale * 0.35 + pulseB * effect.baseScale * 0.05;
			effect.flames[1].position.y = effect.baseScale * 0.55 + pulseA * effect.baseScale * 0.05;
			effect.flames[2].position.y = effect.baseScale * 0.8 + pulseB * effect.baseScale * 0.04;

			effect.light.intensity = effect.baseLightIntensity + (pulseA + pulseB) * 0.22;
		});
	}

	dispose() {
		this.effects.forEach((effect) => {
			effect.flameGroup.removeFromParent();
			effect.flames.forEach((flame) => {
				flame.material.dispose();
			});
			effect.light.dispose();
		});

		this.effects = [];

		if (this.flameTexture) {
			this.flameTexture.dispose();
			this.flameTexture = null;
		}
	}
}
