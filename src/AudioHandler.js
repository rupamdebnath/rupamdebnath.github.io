import * as THREE from 'three';

export default class AudioHandler {
    constructor(scene, camera, path, listenerPosition = new THREE.Vector3(0, 0, 0)) {
        this.scene = scene;
        this.camera = camera;
        this.path = path;
        this.listenerPosition = listenerPosition;
        this.listener = new THREE.AudioListener();
        this.camera.add(this.listener);
        this.sounds = {};
        this.backgroundMusic = null;
        this.doorSound = null;
        this.userGestureStarted = false;
        this.effectsMuted = false;
    }

    load(path) {
        const audioLoader = new THREE.AudioLoader();
        return new Promise((resolve, reject) => {
            audioLoader.load(path, (buffer) => {
                const audio = new THREE.Audio(this.listener);
                audio.setBuffer(buffer);
                resolve(audio);
            }, undefined, reject);
        });
    }

    async loadBackgroundMusic(musicPath, options = {}) {
        const { loop = true, volume = 0.35, autoplay = true } = options;
        
        try {
            const fullPath = musicPath.endsWith('.mp3') || musicPath.endsWith('.ogg') ? musicPath : `${musicPath}.mp3`;
            
            console.log('Loading background music from:', fullPath);
            
            this.backgroundMusic = await this.load(fullPath);
            this.backgroundMusic.setLoop(loop);
            this.backgroundMusic.setVolume(volume);
            
            console.log('Background music loaded successfully');
            
            if (autoplay) {
                // Browsers block sound until the visitor interacts, and resume() would wait until then.
                if (this.listener.context.state === 'suspended') {
                    this._setupUserGestureStart();
                    return this.backgroundMusic;
                }

                try {
                    this.backgroundMusic.play();
                    console.log('Background music started automatically');
                    this.userGestureStarted = true;
                } catch (autoplayError) {
                    console.warn('Autoplay failed, waiting for user interaction:', autoplayError);
                    this._setupUserGestureStart();
                }
            }
            
            return this.backgroundMusic;
        } catch (error) {
            console.error('Failed to load background music:', error);
            throw error;
        }
    }

    _setupUserGestureStart() {
        const events = ['click', 'keydown', 'touchend'];
        const startMusic = () => {
            events.forEach((name) => window.removeEventListener(name, startMusic));
            if (this.musicStoppedByUser) {
                return;
            }
            if (this.listener.context.state === 'suspended') {
                this.listener.context.resume();
            }
            if (this.backgroundMusic && !this.backgroundMusic.isPlaying) {
                this.backgroundMusic.play();
                console.log('Background music started on user gesture');
            }
            this.userGestureStarted = true;
        };
        
        events.forEach((name) => window.addEventListener(name, startMusic));
    }

    stopBackgroundMusic() {
        if (this.backgroundMusic && this.backgroundMusic.isPlaying) {
            this.backgroundMusic.stop();
        }
    }

    async playBackgroundMusic() {
        if (!this.backgroundMusic) {
            console.warn('Background music not loaded yet');
            return false;
        }

        if (this.listener.context.state === 'suspended') {
            await this.listener.context.resume();
        }

        if (!this.backgroundMusic.isPlaying) {
            this.backgroundMusic.play();
        }

        return this.backgroundMusic.isPlaying;
    }

    async toggleBackgroundMusic() {
        if (!this.backgroundMusic) {
            console.warn('Background music not loaded yet');
            return false;
        }

        if (this.backgroundMusic.isPlaying) {
            this.musicStoppedByUser = true;
            this.backgroundMusic.stop();
            return false;
        }

        this.musicStoppedByUser = false;
        return this.playBackgroundMusic();
    }

    isBackgroundMusicPlaying() {
        return !!(this.backgroundMusic && this.backgroundMusic.isPlaying);
    }

    setVolume(volume) {
        if (this.backgroundMusic) {
            this.backgroundMusic.setVolume(volume);
        }
    }

    async loadDoorSound(soundPath, options = {}) {
        const { volume = 0.5, loop = false } = options;
        
        try {
            const fullPath = soundPath.endsWith('.mp3') || soundPath.endsWith('.ogg') ? soundPath : `${soundPath}.mp3`;
            
            console.log('Loading door sound from:', fullPath);
            
            this.doorSound = await this.load(fullPath);
            this.doorSound.setLoop(loop);
            this.doorSound.setVolume(volume);
            
            console.log('Door sound loaded successfully');
            return this.doorSound;
        } catch (error) {
            console.error('Failed to load door sound:', error);
            throw error;
        }
    }

    playDoorSound() {
        if (this.effectsMuted) {
            return;
        }
        if (!this.doorSound) {
            console.warn('Door sound not loaded yet');
            return;
        }
        
        // Resume audio context if suspended
        if (this.listener.context.state === 'suspended') {
            this.listener.context.resume();
        }
        
        // Stop if already playing and restart
        if (this.doorSound.isPlaying) {
            this.doorSound.stop();
        }
        
        this.doorSound.play();
        console.log('Door sound playing');
    }

    dispose() {
        this.stopBackgroundMusic();
        if (this.doorSound && this.doorSound.isPlaying) {
            this.doorSound.stop();
        }
        if (this.listener) {
            this.listener.context.close();
        }
    }

}