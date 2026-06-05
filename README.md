# LV-426 Resonance Chamber - Cyber Crystal Web Experience

This repository hosts a real-time, interactive 3D WebGL experience built with Three.js. The application features an unstable energy crystal rotating on a horizontal axis (X-axis), suspended inside a cybernetic containment field and rendered on top of a seamless cave backdrop. A sci-fi heads-up display (HUD) provides live diagnostics and telemetry gauges.

This project was built using the Antigravity AI coding assistant for educational and experimental purposes, focusing on 3D graphics rendering and low-latency WebSocket data streaming.

---

## Preview

The following screen recording demonstrates the application's real-time connection and visual feedback loop:

![Cyber Crystal Web Experience](./src/assets/preview.webp)

---

## Core Architecture and Features

### 1. Real-Time BTC Transaction Inflow Radar
*   The radar visualizes live trade ticks from the Binance WebSocket API (subscribing to the multiplexed stream: `wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/btcusdt@aggTrade`).
*   Every trade execution is plotted as a particle spawning on the outer boundary and floating towards the central crystal core:
    *   **Green particles** represent BUY orders.
    *   **Red/Pink particles** represent SELL orders.
    *   **Particle scale** is calculated dynamically based on transaction size: size = 1.8 + sqrt(quantity) * 2.2.
*   When the radar sweep line intersects a particle, it flashes and displays its exact BTC volume using a monospace HUD font.
*   The HUD prints real-time aggregate statistics: transaction flow rate (FLOW in tx/s), 10-second volume bias (BIAS in BTC), and the maximum single trade volume recorded (MAX T).

### 2. Multi-Coordinate Crystal Deformation (Dynamic Physics)
*   The crystal geometry is deformed in real-time based on live trade volatility (btcInstability).
*   **Axial Wobble Bend**: A low-frequency wave sways the crystal along its main axis like a flexible plasma beam.
*   **High-Frequency Spikes**: Needle-like spikes protrude from the surface on high-volume transaction ticks.
*   **Neon Outlines**: Edge geometries are recomputed on-the-fly to snap glowing lines to the deformed crystal facets. The edge colors interpolate from stable cyan to warning magenta based on volatility, accompanied by rapid opacity flickering to simulate electrical discharges.

### 3. Whale Alert System and HUD Glitches
*   Large transactions (>= 2.0 BTC) trigger a whale warning in the terminal console.
*   The warning initiates a temporary CSS skew and chromatic aberration glitch on the HUD panels, flares the internal crystal lights, and shoots a burst of particles from the crystal surface.

### 4. Holo Mode and Interaction Layer
*   **Material Swap**: Seamlessly transitions the crystal material between a refractive physical glass shader (with transmission, thickness, and iridescence) and a custom holographic shader (with Fresnel rim glows, scrolling scanlines, and grid arrays).
*   **Mouse telemetry**: Features click-to-discharge particle bursts, click-and-drag manual rotation overrides, and a raycasted cursor telemetry tooltip.

---

## Quick Start

The project is structured around Vite for bundling and local hosting.

### Prerequisites
*   Node.js (LTS version recommended) installed on your system.

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Local Development Server
```bash
npm run dev
```
Open your browser and navigate to the local server address (typically `http://localhost:5173/`).

### 3. Build for Production
```bash
npm run build
```
Vite compiles, minifies, and optimizes the assets into the `dist/` directory. The build configuration uses relative asset paths (`base: './'`), making the compiled directory fully portable for deployment on GitHub Pages or local previewing.

---

## Project Structure

```text
├── dist/                  # Production-ready compiled output
├── src/
│   ├── assets/            # Static image assets (cave background, previews)
│   ├── main.js            # Core Three.js setup, physics loop, and WebSockets
│   └── style.css          # Glassmorphism layouts and glitch animations
├── index.html             # Main entrypoint markup and HUD overlays
├── vite.config.js         # Build settings for relative asset paths
└── package.json           # Project manifests and dependencies
```
