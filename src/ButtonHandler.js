import * as THREE from 'three';
import ThreeMeshUI from 'three-mesh-ui';

const COLORS = { normal: 0x6666ff, hover: 0x9999ff, pressed: 0xff0000 };

export default class ButtonHandler {
    // Turned off while a game or a menu is on screen.
    static enabled = true;

    constructor(scene, camera, renderer, position = new THREE.Vector3(0, 0, 0), rotation) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;

        this.position = position;
        this.rotation = new THREE.Euler(
        THREE.MathUtils.degToRad(rotation.x),
        THREE.MathUtils.degToRad(rotation.y),
        THREE.MathUtils.degToRad(rotation.z)
        );

        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();

        this.state = 'normal';
        this.audioHandler = null;
        this.clickCallback = () => {};

        this.init();
        this.setupEvents();
    }

    init() {
        this.container = new ThreeMeshUI.Block({
            width: 1.2,
            height: 0.5,
            padding: 0.05,
            justifyContent: 'center',
            alignItems: 'center',
            fontFamily: './fonts/Roboto-msdf.json',
            fontTexture: './fonts/Roboto-msdf.png',
            backgroundColor: new THREE.Color(0x222222),
            backgroundOpacity: 0.8,
        });

        // Set position from constructor
        this.container.position.copy(this.position);
        this.container.rotation.copy(this.rotation);

        this.scene.add(this.container);

        // Button
        this.button = new ThreeMeshUI.Block({
            width: 1,
            height: 0.3,
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: new THREE.Color(0x6666ff)
        });

        // Text
        this.text = new ThreeMeshUI.Text({
            content: "Click Me",
            fontSize: 0.15
        });

        this.button.add(this.text);
        this.container.add(this.button);
    }

    setupEvents() {
        window.addEventListener('click', (event) => this.onClick(event));
        window.addEventListener('mousemove', (event) => this.onHover(event));
    }

    setText(content) {
        this.text.set({ content });
    }

    setAudioHandler(audioHandler) {
        this.audioHandler = audioHandler;
    }

    getMouse(event) {
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    }

    isPointed(event) {
        // Clicks on the HTML interface must not reach the buttons behind it.
        if (!ButtonHandler.enabled || !(event.target instanceof HTMLCanvasElement) || !this.isVisible()) {
            return false;
        }
        this.getMouse(event);
        this.raycaster.setFromCamera(this.mouse, this.camera);
        return this.raycaster.intersectObject(this.button, true).length > 0;
    }

    isVisible() {
        for (let object = this.button; object; object = object.parent) {
            if (!object.visible) {
                return false;
            }
        }
        return true;
    }

    setState(state) {
        if (state !== this.state) {
            this.state = state;
            this.button.set({ backgroundColor: new THREE.Color(COLORS[state]) });
        }
    }

    onClick(event) {
        if (this.isPointed(event)) {
            this.setState('pressed');
            this.press();
        }
    }

    press() {
        if (this.audioHandler) {
            this.audioHandler.playDoorSound();
        }
        this.clickCallback();
    }

    onHover(event) {
        this.setState(this.isPointed(event) ? 'hover' : 'normal');
    }
}