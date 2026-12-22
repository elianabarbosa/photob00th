# photob00th

A webcam booth that breaks the way the old ones did.

In 2007, laptop photo booths could swap your background for a beach or an aquarium. They worked by memorizing your empty room and deleting anything that matched it. If your face was close to the colour of your wall, your face went too. This project recreates that failure on purpose.

<img width="2789" height="1286" alt="image" src="https://github.com/user-attachments/assets/ce31d0f0-0054-47f3-ada8-d7fda63a0f60" />

## Try it

Open the live page in Chrome on a computer and allow the camera. Pick a backdrop, then **move around**: it only "breaks" when you do.

To run it yourself, serve the folder and open it in a browser. There's nothing to build or install.

```
python3 -m http.server
```

Then go to `http://localhost:8000`.

**Privacy:** your camera is processed in your browser. No photos or video are uploaded. The page does download the person detector from a public CDN.

## How the glitch works

The original's bug came from its method, so a modern background remover looks too clean. This version finds you with a person detector, then breaks the result:

1. **It invents a wall.** Uneven patches close to your skin and clothing tones, fixed in place in the room. It also remembers your real wall as you uncover it.
2. **Whatever matches disappears.** Pixels of you that are too close to that wall become holes.
3. **Movement decides the damage.** Leaning, tilting or coming closer changes what matches, and moving knocks out extra pieces around the part that moved. Hold still and it freezes.
4. **Bits of your room leak through**, following things that stand out, like lamps and edges.
5. **Your eyes are mostly protected**, so photos stay readable.
6. **The camera is made worse**: low resolution, grain and a little smear.

## What's in here

| File | What it does |
|---|---|
| `effect.js` | The glitch and the old-camera look |
| `booth.js` | Grid, countdown, sounds, photo strip, window |
| `backdrops.js` | Eight animated backdrops, drawn in code |
| `style.css` | The glossy late-2000s interface |

## How it was made

Concept, art direction and testing by [Eliana Barbosa](https://github.com/elianabarbosa). The code was written with Claude, Anthropic's AI model, over many rounds of feedback. A few that shaped it:

- **"The damage looks too perfect."** The first versions removed the same amount every frame, so it looked designed. Damage now depends on your pose.
- **"Both eyebrows disappearing is too on the nose."** The eye protection had a neat edge, and damage collected along it. The edge is now uneven.
- **"Breaking should only be due to movement."** Random timers made it feel fake, so everything now runs on a clock that stops when you do.

Person and face detection use [MediaPipe](https://github.com/google-ai-edge/mediapipe).

## Credits

Inspired by Photo Booth, made by Apple. This project is not affiliated with or endorsed by Apple.
