// Keyboard + touch state shared by the player and the games.
const KEY_ACTIONS = {
    KeyW: 'forward', ArrowUp: 'forward',
    KeyS: 'back', ArrowDown: 'back',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'run', ShiftRight: 'run',
    Space: 'action',
    KeyE: 'interact',
    Escape: 'pause', KeyP: 'pause'
};

const SWIPE_DISTANCE = 28;

export default class Input {
    constructor(surface) {
        this.surface = surface;
        this.held = new Set();
        this.analog = { x: 0, y: 0 };
        this.listeners = new Set();
        this.gesture = null;

        window.addEventListener('keydown', (event) => this.onKey(event, true));
        window.addEventListener('keyup', (event) => this.onKey(event, false));
        // Without this, alt-tabbing while holding W keeps the player walking forever.
        window.addEventListener('blur', () => this.reset());

        surface.addEventListener('pointerdown', (event) => this.onPointerDown(event));
        surface.addEventListener('pointermove', (event) => this.onPointerMove(event));
        surface.addEventListener('pointerup', () => { this.gesture = null; });
        surface.addEventListener('pointercancel', () => { this.gesture = null; });
    }

    // callback(action) fires once per press. 'swipe-left', 'swipe-right', 'swipe-up', 'swipe-down' and 'tap' come from the canvas.
    onAction(callback) {
        this.listeners.add(callback);
        return () => this.listeners.delete(callback);
    }

    emit(action) {
        [...this.listeners].forEach((callback) => callback(action));
    }

    onKey(event, isDown) {
        const action = KEY_ACTIONS[event.code];
        if (!action || event.ctrlKey || event.metaKey || event.altKey) {
            return;
        }

        if (!isDown) {
            this.held.delete(action);
            return;
        }

        const onControl = event.target instanceof Element && event.target.closest('button, a, input');
        if (onControl && action === 'action') {
            return; // Space activates the focused button instead
        }
        if (event.code === 'Space' || event.code.startsWith('Arrow')) {
            event.preventDefault();
        }
        this.held.add(action);
        if (!event.repeat) {
            this.emit(action);
        }
    }

    onPointerDown(event) {
        this.gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, swiped: false };
        this.emit('tap');
    }

    onPointerMove(event) {
        const gesture = this.gesture;
        if (!gesture || gesture.swiped || gesture.id !== event.pointerId) {
            return;
        }
        const dx = event.clientX - gesture.x;
        const dy = event.clientY - gesture.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_DISTANCE) {
            return;
        }
        gesture.swiped = true;
        if (Math.abs(dx) > Math.abs(dy)) {
            this.emit(dx < 0 ? 'swipe-left' : 'swipe-right');
        } else {
            this.emit(dy < 0 ? 'swipe-up' : 'swipe-down');
        }
    }

    isHeld(action) {
        return this.held.has(action);
    }

    setHeld(action, pressed) {
        if (pressed) {
            this.held.add(action);
        } else {
            this.held.delete(action);
        }
    }

    setAnalog(x, y) {
        this.analog.x = x;
        this.analog.y = y;
    }

    get forward() {
        const keys = (this.isHeld('forward') ? 1 : 0) - (this.isHeld('back') ? 1 : 0);
        return Math.max(-1, Math.min(1, keys + this.analog.y));
    }

    // Positive turns left, matching rotation.y
    get turn() {
        const keys = (this.isHeld('left') ? 1 : 0) - (this.isHeld('right') ? 1 : 0);
        return Math.max(-1, Math.min(1, keys - this.analog.x));
    }

    reset() {
        this.held.clear();
        this.setAnalog(0, 0);
    }
}
