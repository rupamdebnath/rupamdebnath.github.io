// Shows "E - do something" when the player stands next to something usable.
export default class Interactions {
    constructor(input, player) {
        this.player = player;
        this.enabled = false;
        this.items = [];
        this.current = null;

        this.prompt = document.createElement('button');
        this.prompt.type = 'button';
        this.prompt.className = 'interact-prompt';
        this.prompt.hidden = true;
        this.prompt.innerHTML = '<kbd class="for-keys">E</kbd><span></span>';
        this.prompt.addEventListener('click', () => {
            this.prompt.blur();
            this.use();
        });
        document.body.appendChild(this.prompt);

        input.onAction((action) => {
            if (action === 'interact') {
                this.use();
            }
        });
    }

    // label: () => string
    add({ x, z, radius, label, action }) {
        this.items.push({ x, z, radius, label, action });
    }

    use() {
        if (this.enabled && this.current) {
            this.current.action();
        }
    }

    update() {
        let nearest = null;
        if (this.enabled && this.player.model) {
            const { x, z } = this.player.position;
            let best = Infinity;
            this.items.forEach((item) => {
                const distance = Math.hypot(item.x - x, item.z - z);
                if (distance < item.radius && distance < best) {
                    best = distance;
                    nearest = item;
                }
            });
        }
        this.current = nearest;
        this.prompt.hidden = !nearest;
        if (nearest) {
            const text = nearest.label();
            if (this.prompt.lastChild.textContent !== text) {
                this.prompt.lastChild.textContent = text;
            }
        }
    }
}
