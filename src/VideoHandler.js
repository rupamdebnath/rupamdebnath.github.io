import * as THREE from 'three';
import TextHandler from './TextHandler.js';
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';

const FRAME_BORDER = 0.06;
const TEXT_PANEL = { width: 3, height: 2, margin: 0.1, gap: 0.05, fontSize: 0.14 };

// A screen shows the video's thumbnail until it is clicked. Only then is the YouTube player created, in the
// CSS layer behind the canvas, and the screen becomes a transparent hole the player shows through.
// That keeps the page light and lets houses, trees and the player pass in front of a playing video.
export default class VideoHandler {
    static active = null;

    constructor(scene, camera, options = {}) {
        this.scene = scene;
        this.camera = camera;
        this.canvas = options.canvas;
        this.textureLoader = options.textureLoader || new THREE.TextureLoader();
        this.collision = options.collision || null;
        this.screen = null;
        this.playerObject = null;
        this.position = null;
        this.rotation = { x: 0, y: 0, z: 0 }; // degrees
        this.textHandler = null;
    }

    normalizeRotationDeg(rotation) {
        if (rotation && rotation.isEuler) {
            return {
                x: THREE.MathUtils.radToDeg(rotation.x),
                y: THREE.MathUtils.radToDeg(rotation.y),
                z: THREE.MathUtils.radToDeg(rotation.z)
            };
        }

        return {
            x: rotation?.x || 0,
            y: rotation?.y || 0,
            z: rotation?.z || 0
        };
    }

    addYouTubeScreen({
        videoId,
        position = new THREE.Vector3(0, 2, -6),
        rotation = { x: 0, y: 0, z: 0 },
        width = 1280,
        height = 720,
        worldScale = 0.003,
        controls = 1,
        start = 0,
        mute = 1
    }) {
        if (!videoId) {
            throw new Error('videoId is required for addYouTubeScreen');
        }

        this.video = { videoId, width, height, worldScale, controls, start, mute };
        this.position = position;
        this.rotation = this.normalizeRotationDeg(rotation);

        const worldWidth = width * worldScale;
        const worldHeight = height * worldScale;
        const rotationY = THREE.MathUtils.degToRad(this.rotation.y);

        this.screen = new THREE.Group();
        this.screen.position.copy(position);
        this.screen.rotation.set(
            THREE.MathUtils.degToRad(this.rotation.x),
            rotationY,
            THREE.MathUtils.degToRad(this.rotation.z)
        );

        const board = new THREE.Mesh(
            new THREE.BoxGeometry(worldWidth + FRAME_BORDER * 2, worldHeight + FRAME_BORDER * 2, 0.08),
            new THREE.MeshStandardMaterial({ color: '#15191f', roughness: 0.6 })
        );
        board.position.z = -0.05;
        board.castShadow = true;

        // hqdefault is 4:3 with black bars, so show only its middle 16:9 part.
        const thumbnail = this.textureLoader.load(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
        thumbnail.colorSpace = THREE.SRGBColorSpace;
        thumbnail.repeat.set(1, 0.75);
        thumbnail.offset.set(0, 0.125);
        this.thumbnailMaterial = new THREE.MeshBasicMaterial({ map: thumbnail });
        this.holeMaterial = new THREE.MeshBasicMaterial({
            color: '#000000', opacity: 0, blending: THREE.NoBlending, fog: false
        });

        this.surface = new THREE.Mesh(new THREE.PlaneGeometry(worldWidth, worldHeight), this.thumbnailMaterial);
        this.playIcon = this.createPlayIcon();
        this.screen.add(board, this.surface, this.playIcon);
        this.scene.add(this.screen);

        this.collision?.addBox({
            x: position.x, z: position.z, halfX: worldWidth / 2, halfZ: 0.1, rotation: rotationY, height: 4
        });

        return this.screen;
    }

    createPlayIcon() {
        const icon = new THREE.Group();
        const disc = new THREE.Mesh(
            new THREE.CircleGeometry(0.26, 32),
            new THREE.MeshBasicMaterial({ color: '#0b141f', transparent: true, opacity: 0.75 })
        );
        const triangle = new THREE.Mesh(
            new THREE.CircleGeometry(0.13, 3),
            new THREE.MeshBasicMaterial({ color: '#ffffff' })
        );
        disc.position.z = 0.01;
        triangle.position.set(0.02, 0, 0.02);
        icon.add(disc, triangle);
        return icon;
    }

    play() {
        VideoHandler.active?.stop();
        VideoHandler.active = this;

        const { videoId, width, height, worldScale, controls, start, mute } = this.video;
        const frame = document.createElement('div');
        frame.className = 'video-screen';
        frame.style.width = `${width}px`;
        frame.style.height = `${height}px`;

        const iframe = document.createElement('iframe');
        iframe.className = 'video-screen-iframe';
        iframe.title = 'Project video';
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1&controls=${controls}&start=${start}&mute=${mute}`;
        frame.appendChild(iframe);

        // While the pointer is over the video it talks to YouTube's own controls; outside it, to the game.
        frame.addEventListener('pointerleave', () => this.releasePointer());

        this.playerObject = new CSS3DObject(frame);
        this.playerObject.position.copy(this.screen.position);
        this.playerObject.rotation.copy(this.screen.rotation);
        this.playerObject.scale.setScalar(worldScale);
        this.scene.add(this.playerObject);

        this.surface.material = this.holeMaterial;
        this.playIcon.visible = false;
    }

    capturePointer() {
        this.canvas.style.pointerEvents = 'none';
    }

    releasePointer() {
        if (this.canvas.style.pointerEvents !== 'none') {
            return;
        }
        this.canvas.style.pointerEvents = '';
        // Clicking inside the player moves keyboard focus into it; take it back so WASD keeps working.
        if (document.activeElement?.tagName === 'IFRAME') {
            document.activeElement.blur();
            window.focus();
        }
    }

    stop() {
        if (!this.playerObject) {
            return;
        }
        this.releasePointer();
        this.scene.remove(this.playerObject); // CSS3DObject removes its DOM element as well
        this.playerObject = null;
        this.surface.material = this.thumbnailMaterial;
        this.playIcon.visible = true;
        if (VideoHandler.active === this) {
            VideoHandler.active = null;
        }
    }

    addText(renderer, content) {
        // Stands on top of the video's frame. Overlapping it makes the two surfaces flicker.
        const { width, height, margin, gap, fontSize } = TEXT_PANEL;
        const frameTop = (this.video.height * this.video.worldScale) / 2 + FRAME_BORDER;
        this.textHandler = new TextHandler(
            this.scene,
            this.camera,
            renderer,
            new THREE.Vector3(this.position.x, this.position.y + frameTop + gap + height / 2, this.position.z),
            this.rotation
        );
        this.textHandler.setSize(width, height);
        this.textHandler.textBlock.set({ width: width - margin * 2 });
        this.textHandler.setFontSize(fontSize);
        this.textHandler.setText(content);
        this.textHandler.setButtonInvisible(false);
    }

    dispose() {
        this.stop();
        this.scene.remove(this.screen);
        this.thumbnailMaterial.map.dispose();
        this.thumbnailMaterial.dispose();
        this.holeMaterial.dispose();
    }
}
