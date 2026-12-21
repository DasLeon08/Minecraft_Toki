import * as THREE from 'three';

/**
 * Farben werden 1:1 so ausgegeben, wie sie in der Pixel-Art definiert sind.
 * Muss vor der ersten `THREE.Color` geladen werden – darum als eigenes Modul.
 */
THREE.ColorManagement.enabled = false;
