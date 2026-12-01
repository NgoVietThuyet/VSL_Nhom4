import React from 'react';
import Svg, { Line, Circle } from 'react-native-svg';

const EDGES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],
  [13,17],[0,17],[17,18],[18,19],[19,20]];

// Display on the captured image using contain, not over a differently cropped live preview.
export default function HandLandmarksSVG({ width, height, landmarks = [], errorIds = [] }) {
  if (!width || !height || landmarks.length !== 21) return null;
  const invalid = new Set(errorIds);
  const color = (id) => invalid.has(id) ? '#ff6464' : '#4edea3';
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      {EDGES.map(([a,b]) => (
        <Line key={`${a}-${b}`} x1={landmarks[a][0]*width} y1={landmarks[a][1]*height}
          x2={landmarks[b][0]*width} y2={landmarks[b][1]*height}
          stroke={invalid.has(a) || invalid.has(b) ? '#ff6464' : '#4edea3'} strokeWidth={2} />
      ))}
      {landmarks.map((p,i) => <Circle key={i} cx={p[0]*width} cy={p[1]*height} r={3} fill={color(i)} />)}
    </Svg>
  );
}
