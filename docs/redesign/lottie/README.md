# Lottie

18 animations, bodymovin 5.7 JSON, shape layers only (no images, no expressions, no effects), 60 fps. Open `preview.html` in any browser to see them all (it loads lottie-web from cdnjs). Click a card to replay a one-shot.

Usage, timings and where each one goes are in `../03-MOTION-AND-HAPTICS.md`.

```tsx
import LottieView from 'lottie-react-native';
<LottieView source={require('./lottie/stamp-good.json')} autoPlay loop={false} style={{ width: 140, height: 140 }} />
```
