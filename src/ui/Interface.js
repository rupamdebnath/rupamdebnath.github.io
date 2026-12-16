const createElement = (className, html) => {
    const element = document.createElement('div');
    element.className = className;
    element.innerHTML = html;
    document.body.appendChild(element);
    return element;
};

const isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches;

// All fixed HTML around the 3D view: title card, top bar, help, touch controls, contact card.
export default class Interface {
    constructor({ input, audioHandler }) {
        this.input = input;
        this.audioHandler = audioHandler;
        document.body.classList.toggle('is-touch', isTouchDevice);

        this.createIntro();
        this.createTopBar();
        this.createContactCard();
        this.createTouchControls();
        this.notice = createElement('notice', '');
        this.notice.setAttribute('role', 'status');
        this.noticeUntil = 0;

        input.onAction((action) => {
            if (action === 'pause') {
                this.closeContact();
            }
        });
    }

    createIntro() {
        this.intro = createElement('intro', `
            <div class="intro-card">
                <h1>Rupam Debnath</h1>
                <p>Unity and VR developer. Walk the forest to see my work, or play a few games I hid in it.</p>
                <div class="intro-progress" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100"><i></i></div>
                <div class="intro-actions" hidden>
                    <button type="button" class="ui-button is-primary" id="intro-explore">Explore the forest</button>
                    <button type="button" class="ui-button" id="intro-play">Play the games</button>
                </div>
            </div>
        `);
    }

    setProgress(fraction) {
        const bar = this.intro.querySelector('.intro-progress');
        bar.firstElementChild.style.width = `${fraction * 100}%`;
        bar.setAttribute('aria-valuenow', Math.round(fraction * 100));
    }

    // choose('explore' | 'play')
    showChoices(choose) {
        this.intro.querySelector('.intro-progress').hidden = true;
        this.intro.querySelector('.intro-actions').hidden = false;
        const explore = this.intro.querySelector('#intro-explore');
        explore.addEventListener('click', () => choose('explore'));
        this.intro.querySelector('#intro-play').addEventListener('click', () => choose('play'));
        explore.focus({ preventScroll: true });
    }

    hideIntro() {
        this.intro.classList.add('is-leaving');
        setTimeout(() => this.intro.remove(), 500);
        document.activeElement?.blur();
    }

    createTopBar() {
        this.topBar = createElement('top-bar', `
            <button type="button" class="ui-button is-primary" id="games-btn">Play games</button>
            <button type="button" class="ui-button" id="music-toggle-btn" aria-pressed="true"></button>
            <button type="button" class="ui-button" id="effects-toggle-btn" aria-pressed="true"></button>
            <button type="button" class="ui-button" id="help-btn" aria-expanded="false" aria-controls="controls-helper">Controls</button>
        `);
        this.help = createElement('controls-helper', `
            <div class="for-keys">
                <p><b>W A S D</b> or arrows to move the fox</p>
                <p><b>Shift</b> to sprint, <b>Space</b> to jump</p>
                <p><b>E</b> to use what is next to you</p>
                <p><b>Drag</b> with the mouse to look around</p>
                <p><b>Click</b> blue buttons and video screens</p>
            </div>
            <div class="for-touch">
                <p><b>Joystick</b> to move the fox, <b>Run</b> and <b>Jump</b></p>
                <p><b>Drag</b> anywhere else to look around</p>
                <p><b>Tap</b> blue buttons and video screens</p>
            </div>
        `);
        this.help.id = 'controls-helper';
        this.help.hidden = true;

        this.gamesButton = this.topBar.querySelector('#games-btn');
        this.musicButton = this.topBar.querySelector('#music-toggle-btn');
        this.effectsButton = this.topBar.querySelector('#effects-toggle-btn');
        this.helpButton = this.topBar.querySelector('#help-btn');

        this.musicButton.addEventListener('click', async () => {
            await this.audioHandler.toggleBackgroundMusic();
            this.updateSoundLabels();
        });
        this.effectsButton.addEventListener('click', () => {
            this.audioHandler.effectsMuted = !this.audioHandler.effectsMuted;
            this.updateSoundLabels();
        });
        this.helpButton.addEventListener('click', () => this.toggleHelp());
        // Keep the keyboard on the game after using a button
        this.topBar.addEventListener('click', () => document.activeElement?.blur());
        this.updateSoundLabels();
    }

    updateSoundLabels() {
        const music = this.audioHandler.isBackgroundMusicPlaying();
        const effects = !this.audioHandler.effectsMuted;
        this.musicButton.textContent = `Music ${music ? 'on' : 'off'}`;
        this.musicButton.setAttribute('aria-pressed', music);
        this.effectsButton.textContent = `Sounds ${effects ? 'on' : 'off'}`;
        this.effectsButton.setAttribute('aria-pressed', effects);
    }

    toggleHelp(visible = this.help.hidden) {
        this.help.hidden = !visible;
        this.helpButton.setAttribute('aria-expanded', visible);
    }

    showNotice(text, seconds = 3) {
        const now = performance.now();
        if (now < this.noticeUntil) {
            return;
        }
        this.noticeUntil = now + seconds * 1000 + 1500;
        this.notice.textContent = text;
        this.notice.classList.add('is-visible');
        setTimeout(() => this.notice.classList.remove('is-visible'), seconds * 1000);
    }

    createContactCard() {
        this.contact = createElement('contact-overlay', `
            <div class="contact-overlay-card" role="dialog" aria-modal="true" aria-label="Contact links">
                <h3>Contact</h3>
                <a href="mailto:rdebmail@gmail.com">rdebmail@gmail.com</a>
                <a href="https://www.linkedin.com/in/devrupam" target="_blank" rel="noopener noreferrer">LinkedIn profile</a>
                <a href="https://github.com/rupamdebnath" target="_blank" rel="noopener noreferrer">GitHub profile</a>
                <button class="ui-button" type="button">Close</button>
            </div>
        `);
        this.contact.addEventListener('click', (event) => {
            if (event.target === this.contact || event.target.closest('button')) {
                this.closeContact();
            }
        });
    }

    openContact() {
        this.contact.classList.add('is-visible');
        this.contact.querySelector('a').focus({ preventScroll: true });
    }

    closeContact() {
        if (this.contact.classList.contains('is-visible')) {
            this.contact.classList.remove('is-visible');
            document.activeElement?.blur();
        }
    }

    createTouchControls() {
        this.touchControls = createElement('mobile-controls', `
            <div class="mobile-joystick" aria-label="Movement joystick">
                <div class="mobile-joystick-knob"></div>
            </div>
            <div class="mobile-buttons">
                <button class="mobile-btn" type="button" id="mobile-action-btn"></button>
                <button class="mobile-btn" type="button" id="mobile-run-btn">Run</button>
            </div>
        `);
        this.actionButton = this.touchControls.querySelector('#mobile-action-btn');
        this.runButton = this.touchControls.querySelector('#mobile-run-btn');

        this.actionButton.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            this.input.emit('action');
        });
        const setRun = (pressed) => (event) => {
            event.preventDefault();
            this.input.setHeld('run', pressed);
        };
        this.runButton.addEventListener('pointerdown', setRun(true));
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((name) => {
            this.runButton.addEventListener(name, setRun(false));
        });
        this.setupJoystick();
    }

    setupJoystick() {
        const base = this.touchControls.querySelector('.mobile-joystick');
        const knob = this.touchControls.querySelector('.mobile-joystick-knob');
        let pointerId = null;

        const move = (event) => {
            const rect = base.getBoundingClientRect();
            const maxRadius = rect.width * 0.35;
            let dx = event.clientX - (rect.left + rect.width / 2);
            let dy = event.clientY - (rect.top + rect.height / 2);
            const distance = Math.hypot(dx, dy);
            if (distance > maxRadius) {
                dx *= maxRadius / distance;
                dy *= maxRadius / distance;
            }
            this.input.setAnalog(dx / maxRadius, -dy / maxRadius);
            knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        };
        const end = (event) => {
            if (event.pointerId !== pointerId) {
                return;
            }
            pointerId = null;
            this.input.setAnalog(0, 0);
            knob.style.transform = 'translate(-50%, -50%)';
        };

        base.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            pointerId = event.pointerId;
            base.setPointerCapture(event.pointerId);
            move(event);
        });
        base.addEventListener('pointermove', (event) => {
            if (event.pointerId === pointerId) {
                move(event);
            }
        });
        base.addEventListener('pointerup', end);
        base.addEventListener('pointercancel', end);
    }

    // Shows only what makes sense for the current arcade state
    setArcadeState(state, info) {
        const isExploring = state === 'closed';
        const usesJoystick = isExploring || (info?.touch === 'joystick' && ['countdown', 'playing'].includes(state));
        this.topBar.hidden = !isExploring;
        if (!isExploring) {
            this.toggleHelp(false);
            this.closeContact();
            this.notice.classList.remove('is-visible');
        }
        this.touchControls.hidden = !usesJoystick;
        this.runButton.hidden = !isExploring; // games always run
        const actionLabel = isExploring ? 'Jump' : info?.actionLabel;
        this.actionButton.hidden = !actionLabel;
        this.actionButton.textContent = actionLabel || '';
    }
}
