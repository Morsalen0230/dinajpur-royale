# Dinajpur Royale — Game Brief

## Vision
**Dinajpur Royale** is a lightweight, Free Fire-inspired 3D Third-Person Battle Royale set across an authentic stylized Bermuda-scale tactical island inspired by **Dinajpur, Rangpur Division, Bangladesh**. Designed for **Google Play Store (`.aab` / `.apk`)**, **Windows PC (`.exe`)**, and **Web (HTML5)**, running smoothly even on 2–4 GB RAM Android devices using Godot 4.4's `gl_compatibility` renderer.

## Dinajpur Map Drop Zones (POIs)
1. **Kantajew Temple (কান্তজিউ মন্দির)** — Center high-tier hot-drop landmark with terracotta-toned temple structure & courtyards.
2. **Dinajpur Rajbari (দিনাজপুর রাজবাড়ী)** — Historic palace wings, pillars, and tactical courtyard cover.
3. **Ramsagar Dighi (রামসাগর দীঘি)** — Large central-south lake, ghat stairs, and surrounding forest cover.
4. **HSTU Campus (হাজী দানেশ বিশ্ববিদ্যালয়)** — Multi-building academic compound for close/mid-range combat.
5. **Barapukuria Coal Mine (বড়পুকুরিয়া কয়লাখনি)** — Industrial warehouses, coal silos, and metal cover (Factory vibe).
6. **Swapnapuri Park (স্বপ্নপুরী)** — Colorful archway, open plaza, and tactical pavilions.
7. **Gora-e-Shahid Boro Math & Rail Station (বড়মাঠ ও রেলস্টেশন)** — Iconic Eidgah minar wall, railway platform, and open final-zone field.
8. **Punarbhaba River & Bridge (পুনর্ভবা নদী ও ব্রিজ)** — River dividing east/west sectors with strategic bridge chokepoints.
9. **Dinajpur Litchi Bagan (লিচু বাগান)** — Lush orchard zone for stealth rotations and ambushes.

## Playable Characters & Active Skills (`.glb` Ready)
Drop custom 3D `.glb` characters into `assets/characters/` (`rocky.glb`, `tanha.glb`, `kabir.glb`, `arif.glb`, or any `.glb` file) — automatically loaded and rigged at runtime with procedural Free Fire-style 3D humanoid fallback when absent:
- **Rocky (রকি — Rusher)**: *Dash Rush* (+45% movement speed for 6s)
- **Tanha (তানহা — Medic)**: *Healing Rhythm* (Restores +50 HP over 5s + +15% speed)
- **Kabir (কবীর — Defender)**: *Force Dome* (65% incoming damage reduction energy shield for 5s)
- **Arif (আরিফ — Marksman)**: *Eagle Focus* (+40% weapon damage & tighter precision for 6s)

## Weapons & Loop
- Select Character + Graphics Quality (`Smooth` for 2GB RAM, `Standard`, `Ultra`) in 3D Lobby
- Choose Drop Zone on the interactive **Dinajpur Bermuda Tactical Map** -> Sky-drop onto POI
- Loot crates (AR-47, M1887 Shotgun, AWM Sniper, Medkits, Armor)
- Fight smart AI Survivors while the **Blue Safe Zone** shrinks across Dinajpur -> **BOOYAH!**
