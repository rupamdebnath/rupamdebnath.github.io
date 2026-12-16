import Hud from './Hud.js';
import Sfx from './Sfx.js';
import FireflyRush from './FireflyRush.js';
import Shepherd from './Shepherd.js';
import TrailRun from './TrailRun.js';
import CraneStack from './CraneStack.js';

export const GAMES = [FireflyRush, Shepherd, TrailRun, CraneStack];

const MEDALS = ['Bronze', 'Silver', 'Gold'];
const COUNTDOWN_STEP = 0.6;

const bestScores = {
    read(id) {
        try {
            return Number(localStorage.getItem(`best-${id}`)) || 0;
        } catch {
            return 0; // storage can be blocked in private windows
        }
    },
    write(id, score) {
        try {
            localStorage.setItem(`best-${id}`, String(score));
        } catch { /* the score just isn't remembered */ }
    }
};

const medalFor = (info, score) => info.medals.filter((target) => score >= target).length;

/*
Runs the games. A game is a class with a static `info` and:
    constructor(context)  build everything; context = { player, collision, camera, scene, input, hud, sfx, finish }
    update(deltaTime)     called only while playing
    onAction(action)      key presses, taps and swipes (optional)
    dispose()             undo everything the constructor did
    view                  { scene, camera } when the game has its own scene; left out when it plays in the forest
States: closed -> menu -> ready -> countdown -> playing <-> paused -> results
*/
export default class Arcade {
    constructor({ renderer, scene, camera, player, collision, input, audioHandler, onStateChange }) {
        this.renderer = renderer;
        this.input = input;
        this.player = player;
        this.sfx = new Sfx(audioHandler);
        this.hud = new Hud();
        this.context = {
            scene, camera, player, collision, input,
            renderer,
            hud: this.hud,
            sfx: this.sfx,
            finish: (score, details, headline) => this.finish(score, details, headline)
        };
        this.onStateChange = onStateChange;

        this.state = 'closed';
        this.Game = null;
        this.game = null;
        this.countdown = 0;

        this.createDom();
        input.onAction((action) => this.onAction(action));
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && this.state === 'playing') {
                this.pause();
            }
        });
    }

    createDom() {
        this.overlay = document.createElement('div');
        this.overlay.className = 'arcade-overlay';
        this.overlay.hidden = true;
        document.body.appendChild(this.overlay);
        this.overlay.addEventListener('click', (event) => {
            const button = event.target.closest('button[data-do]');
            if (button) {
                this.command(button.dataset.do, button.dataset.game);
            }
        });

        this.countdownElement = document.createElement('div');
        this.countdownElement.className = 'arcade-countdown';
        this.countdownElement.hidden = true;
        document.body.appendChild(this.countdownElement);

        this.pauseButton = document.createElement('button');
        this.pauseButton.type = 'button';
        this.pauseButton.className = 'arcade-pause';
        this.pauseButton.textContent = 'Pause';
        this.pauseButton.hidden = true;
        this.pauseButton.addEventListener('click', () => this.pause());
        document.body.appendChild(this.pauseButton);
    }

    command(name, gameId) {
        switch (name) {
            case 'open': return this.prepare(gameId);
            case 'start': return this.startCountdown();
            case 'resume': return this.resume();
            case 'again': return this.prepare(this.Game.info.id, true);
            case 'menu': return this.openMenu();
            case 'close': return this.close();
            case 'copy': return this.copyLink();
        }
    }

    setState(state) {
        this.state = state;
        const isPlaying = state === 'playing';
        this.pauseButton.hidden = !isPlaying;
        this.player.controlsEnabled = isPlaying || state === 'closed';
        this.countdownElement.hidden = state !== 'countdown';
        if (!isPlaying) {
            this.input.reset();
        }
        this.onStateChange(state, this.Game?.info);
    }

    get isPlayingInForest() {
        return !!this.game && !this.game.view;
    }

    showPanel(html, className = '') {
        this.overlay.innerHTML = `<div class="arcade-panel ${className}" role="dialog" aria-modal="true">${html}</div>`;
        this.overlay.hidden = false;
        this.overlay.querySelector('[data-focus]')?.focus({ preventScroll: true });
    }

    hidePanel() {
        this.overlay.hidden = true;
        this.overlay.replaceChildren();
    }

    medalHtml(info, score) {
        const earned = medalFor(info, score);
        return `<ul class="medals">${MEDALS.map((name, i) => `
            <li class="medal is-${name.toLowerCase()} ${i < earned ? 'is-earned' : ''}">
                <i aria-hidden="true"></i>${name} <b>${info.medals[i]}</b>
            </li>`).join('')}</ul>`;
    }

    openMenu() {
        this.unload();
        this.setState('menu');
        this.showPanel(`
            <header class="arcade-header">
                <h2>Forest games</h2>
                <button type="button" class="ui-button" data-do="close">Back to the forest</button>
            </header>
            <div class="game-grid">${GAMES.map(({ info }, i) => {
                const best = bestScores.read(info.id);
                const medal = MEDALS[medalFor(info, best) - 1];
                return `
                <button type="button" class="game-card" style="--accent:${info.color}" data-do="open" data-game="${info.id}" ${i === 0 ? 'data-focus' : ''}>
                    <span class="game-card-title">${info.title}</span>
                    <span class="game-card-text">${info.tagline}</span>
                    <span class="game-card-best">${best ? `Best ${best}${medal ? `, ${medal.toLowerCase()} medal` : ''}` : 'Not played yet'}</span>
                </button>`;
            }).join('')}</div>
        `, 'is-wide');
    }

    // Loads a game behind its start card; skipCard goes straight to the countdown (play again).
    prepare(id, skipCard = false) {
        const Game = GAMES.find(({ info }) => info.id === id);
        if (!Game) {
            return this.openMenu();
        }
        this.unload();
        this.Game = Game;
        this.game = new Game(this.context);
        this.hud.show(!!Game.info.radar);

        if (skipCard) {
            return this.startCountdown();
        }
        this.setState('ready');
        const { info } = Game;
        this.showPanel(`
            <h2 style="--accent:${info.color}">${info.title}</h2>
            <p>${info.goal}</p>
            <dl class="game-controls">
                ${info.controls.map(([keys, touch, does]) => `<div><dt><span class="for-keys">${keys}</span><span class="for-touch">${touch}</span></dt><dd>${does}</dd></div>`).join('')}
            </dl>
            ${this.medalHtml(info, bestScores.read(info.id))}
            <div class="arcade-actions">
                <button type="button" class="ui-button is-primary" data-do="start" data-focus>Start</button>
                <button type="button" class="ui-button" data-do="menu">Other games</button>
            </div>
        `);
    }

    startCountdown() {
        this.hidePanel();
        this.countdown = COUNTDOWN_STEP * 3;
        this.countdownElement.textContent = '';
        this.setState('countdown');
    }

    pause() {
        if (this.state !== 'playing') {
            return;
        }
        this.setState('paused');
        this.showPanel(`
            <h2>Paused</h2>
            <div class="arcade-actions is-stacked">
                <button type="button" class="ui-button is-primary" data-do="resume" data-focus>Resume</button>
                <button type="button" class="ui-button" data-do="again">Restart</button>
                <button type="button" class="ui-button" data-do="menu">Other games</button>
                <button type="button" class="ui-button" data-do="close">Back to the forest</button>
            </div>
        `, 'is-narrow');
    }

    resume() {
        this.startCountdown();
    }

    finish(score, details = [], headline = 'Time is up') {
        const { info } = this.Game;
        const previousBest = bestScores.read(info.id);
        const isBest = score > previousBest;
        if (isBest) {
            bestScores.write(info.id, score);
        }
        const earned = medalFor(info, score);
        const next = info.medals[earned];

        this.sfx.finish();
        this.setState('results');
        this.showPanel(`
            <p class="results-headline">${headline}</p>
            <p class="results-score" style="--accent:${info.color}">${score}</p>
            <p>${isBest ? 'New personal best!' : `Your best is ${previousBest}.`}
               ${next ? `${next - score} more for ${MEDALS[earned].toLowerCase()}.` : 'You have earned every medal.'}</p>
            ${this.medalHtml(info, score)}
            <dl class="results-details">${details.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
            <div class="arcade-actions">
                <button type="button" class="ui-button is-primary" data-do="again" data-focus>Play again</button>
                <button type="button" class="ui-button" data-do="menu">Other games</button>
                <button type="button" class="ui-button" data-do="copy">Copy link to this game</button>
                <button type="button" class="ui-button" data-do="close">Back to the forest</button>
            </div>
        `);
    }

    async copyLink() {
        const url = `${location.origin}${location.pathname}#play=${this.Game.info.id}`;
        const button = this.overlay.querySelector('[data-do="copy"]');
        try {
            await navigator.clipboard.writeText(url);
            button.textContent = 'Link copied';
        } catch {
            window.prompt('Copy this link:', url);
        }
    }

    close() {
        this.unload();
        this.hidePanel();
        this.setState('closed');
    }

    unload() {
        this.game?.dispose();
        this.game = null;
        this.Game = null;
        this.player.alwaysRun = false;
        this.hud.hide();
    }

    onAction(action) {
        if (action === 'pause') {
            if (this.state === 'playing') this.pause();
            else if (this.state === 'paused') this.resume();
            else if (this.state === 'menu') this.close();
            return;
        }
        if (this.state === 'playing') {
            this.game.onAction?.(action);
        }
    }

    update(deltaTime) {
        if (this.state === 'countdown') {
            const before = Math.ceil(this.countdown / COUNTDOWN_STEP);
            if (this.countdownElement.textContent !== String(before)) {
                this.countdownElement.textContent = before;
                this.sfx.tick();
            }
            this.countdown -= deltaTime;
            if (this.countdown <= 0) {
                this.sfx.go();
                this.setState('playing');
            }
        } else if (this.state === 'playing') {
            this.game.update(deltaTime);
        }
    }

    // Returns false when the forest should be drawn instead.
    render() {
        const view = this.game?.view;
        if (!view) {
            return false;
        }
        const aspect = window.innerWidth / window.innerHeight;
        if (view.camera.aspect !== aspect) {
            view.camera.aspect = aspect;
            // Narrow phone screens need a wider lens to show the same width.
            view.camera.fov = aspect < 1 ? Math.min(80, view.fov * (1 + (1 - aspect) * 0.6)) : view.fov;
            view.camera.updateProjectionMatrix();
        }
        this.renderer.render(view.scene, view.camera);
        return true;
    }

    dispose() {
        this.unload();
        this.hud.root.remove();
        this.overlay.remove();
        this.countdownElement.remove();
        this.pauseButton.remove();
    }
}
