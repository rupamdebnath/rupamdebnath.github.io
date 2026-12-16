*This project has been created and first published by Rupam Debnath on March 2026.*

---

# Description

## Overview

This project serves as my portfolio, summarizing most of my important works in Game and VR Development till date. I have used github pages to host my website:

- https://rupamdebnath.github.io

Anyone can visit this link and view my work. The following frameworks/libraries/tools were used to create this project:
- Three.js
- Node.js
- vite
- github pages 
- github Actions

## Features

Various components of three.js has been used to create specific components to handle specific tasks

- PlayerCOntroller component to load and handle player movement
- An AudioHandler component to handle all types of audio
- A VideoHandler component to handle the functions for videos
- TextHandler component handles texts 
- A specific House class that creates the houses with textures and text
- The forest has a boundary: CollisionWorld keeps the fox inside the fence and out of houses, trees and screens, and ForestEdge plants the thick forest behind the fence
- Physics toys (Playground.js) run on [Rapier](https://rapier.rs), the engine behind three.js's own physics addon: balls and a goal, a stack of crates, rubber ducks and swinging lanterns
- A pond with the three.js Water shader, extended with ripples, where the fox swims. The model has no swimming animation, so createSwimClip.js builds one from its skeleton
- Bouncy mushrooms, a flock of birds that flies off when you come close, and paw prints
- YouTube players are only created when a screen is clicked, so the page stays light
- Primitive objects available in three.js such as BoxGeometry, PlaneGeometry, ConeGeometry and SphereGeometry has been used to draw the house and bushes

## Games

Walk into a glowing ring in the forest and press E, or use the "Play games" button. Best scores and medals are saved in your browser. Every game has its own link that you can share:

| Game | What you do | Link |
| --- | --- | --- |
| Firefly Rush | Chain glowing trails against the clock | https://rupamdebnath.github.io/#play=fireflies |
| Shepherd | Drive a nervous flock into the pen | https://rupamdebnath.github.io/#play=shepherd |
| Trail Run | Endless night run, dodge and jump | https://rupamdebnath.github.io/#play=trail |
| Crane Stack | Stack containers with a swinging tower crane | https://rupamdebnath.github.io/#play=crane |

To add a game, create a class in `src/games` (the expected methods are described at the top of `Arcade.js`), add it to `GAMES` there, and give it a place in `Portals.js`.

---

# Instructions

Nothing specific, just open my website at https://rupamdebnath.github.io and you should be good to go both on mobile and PC platforms, although I would suggest running it on PC for better performance.
On mobile, the touch control joystick can be used to control the movements of the fox, while on PC, the standard WASD (or arrow keys) and Shift for sprinting works. Press Space to jump and E to use what is next to you, and drag to look around.

# Resources

- [Threejs Manual and Documentation](https://threejs.org)
- [Bruno Simon](https://bruno-simon.com) - inspired from his work, one of the best developers in three.js out there
- [MrDoob](https://github.com/mrdoob) - of course, the creator of three.js
- [Three.js Examples](https://github.com/mrdoob/three.js/blob/master/examples)
- [Rapier](https://rapier.rs) - the physics engine, Apache 2.0
- [Polyhaven](https://polyhaven.com) - for texures, it's a great free site
- [Pixabay](https://pixabay.com) - for audio assets, another cool site

---