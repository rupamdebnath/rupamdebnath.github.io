const RADAR_SIZE = 120;

// The in-game overlay: score boxes, pop-up messages and the radar.
export default class Hud {
    constructor() {
        this.root = document.createElement('div');
        this.root.className = 'game-hud';
        this.root.hidden = true;
        this.root.innerHTML = `
            <div class="hud-stats"></div>
            <canvas class="hud-radar" aria-hidden="true"></canvas>
            <div class="hud-pops" aria-live="polite"></div>
        `;
        document.body.appendChild(this.root);

        this.stats = this.root.querySelector('.hud-stats');
        this.pops = this.root.querySelector('.hud-pops');
        this.radar = this.root.querySelector('.hud-radar');
        const ratio = Math.min(window.devicePixelRatio, 2);
        this.radar.width = RADAR_SIZE * ratio;
        this.radar.height = RADAR_SIZE * ratio;
        this.radarContext = this.radar.getContext('2d');
        this.radarContext.scale(ratio, ratio);
        this.values = [];
    }

    show(withRadar = false) {
        this.root.hidden = false;
        this.radar.hidden = !withRadar;
        this.pops.replaceChildren();
        this.stats.replaceChildren();
        this.values = [];
    }

    hide() {
        this.root.hidden = true;
    }

    // entries: [[label, value, isUrgent]]
    setStats(entries) {
        entries.forEach(([label, value, isUrgent = false], i) => {
            let box = this.stats.children[i];
            if (!box) {
                box = document.createElement('div');
                box.className = 'hud-stat';
                box.append(document.createElement('span'), document.createElement('strong'));
                box.firstChild.textContent = label;
                this.stats.appendChild(box);
            }
            const key = `${value}|${isUrgent}`;
            if (this.values[i] !== key) {
                this.values[i] = key;
                box.lastChild.textContent = value;
                box.classList.toggle('is-urgent', isUrgent);
            }
        });
    }

    pop(text, kind = 'good') {
        const element = document.createElement('div');
        element.className = `hud-pop is-${kind}`;
        element.textContent = text;
        element.addEventListener('animationend', () => element.remove());
        this.pops.prepend(element);
        while (this.pops.children.length > 3) {
            this.pops.lastChild.remove();
        }
    }

    // The player's heading is always up. points: [{ x, z, color, size }]
    drawRadar(player, points, range, boundaryRadius) {
        const context = this.radarContext;
        const half = RADAR_SIZE / 2;
        const scale = (half - 4) / range;
        const sin = Math.sin(player.rotation.y);
        const cos = Math.cos(player.rotation.y);
        const project = (x, z) => {
            const dx = x - player.position.x;
            const dz = z - player.position.z;
            return [half + (-dx * cos + dz * sin) * scale, half - (dx * sin + dz * cos) * scale];
        };

        context.clearRect(0, 0, RADAR_SIZE, RADAR_SIZE);
        context.save();
        context.beginPath();
        context.arc(half, half, half - 2, 0, Math.PI * 2);
        context.fillStyle = 'rgba(8, 16, 24, 0.72)';
        context.fill();
        context.clip();

        const [centerX, centerY] = project(0, 0);
        context.beginPath();
        context.arc(centerX, centerY, boundaryRadius * scale, 0, Math.PI * 2);
        context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        context.lineWidth = 1.5;
        context.stroke();

        points.forEach(({ x, z, color, size = 2.5 }) => {
            const [px, py] = project(x, z);
            const distance = Math.hypot(px - half, py - half);
            const limit = half - 7;
            const pull = distance > limit ? limit / distance : 1; // keep far targets visible on the rim
            context.beginPath();
            context.arc(half + (px - half) * pull, half + (py - half) * pull, size, 0, Math.PI * 2);
            context.fillStyle = color;
            context.fill();
        });

        context.beginPath();
        context.moveTo(half, half - 6);
        context.lineTo(half + 4.5, half + 5);
        context.lineTo(half - 4.5, half + 5);
        context.closePath();
        context.fillStyle = '#ffffff';
        context.fill();
        context.restore();
    }
}
