import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors } from '@/lib/theme';

export type IconName =
  | 'play' | 'calendar' | 'pin' | 'people' | 'user' | 'bell' | 'plus' | 'chevron' | 'back' | 'share'
  | 'chat' | 'trophy' | 'check' | 'close' | 'filter' | 'clock' | 'search' | 'map' | 'list' | 'link'
  | 'edit' | 'logout' | 'send' | 'shield' | 'ball';

// Stroke icon set drawn for PickleMatch (24x24 grid, 2px stroke).
const paths: Record<IconName, (c: string) => React.ReactNode> = {
  play: (c) => (<><Circle cx={9} cy={9} r={6} stroke={c} strokeWidth={2} fill="none" /><Path d="M13.5 13.5L20 20" stroke={c} strokeWidth={2.4} strokeLinecap="round" /><Circle cx={18} cy={6} r={2} fill={c} /></>),
  calendar: (c) => (<><Rect x={3.5} y={5} width={17} height={15} rx={3} stroke={c} strokeWidth={2} fill="none" /><Path d="M3.5 10h17M8 3v4M16 3v4" stroke={c} strokeWidth={2} strokeLinecap="round" /></>),
  pin: (c) => (<><Path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0113 0c0 5-6.5 11-6.5 11z" stroke={c} strokeWidth={2} fill="none" strokeLinejoin="round" /><Circle cx={12} cy={10} r={2.3} fill={c} /></>),
  people: (c) => (<><Circle cx={9} cy={8} r={3.2} stroke={c} strokeWidth={2} fill="none" /><Path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" /><Path d="M15.5 5.2a3 3 0 010 5.6M18 14.4c1.6.7 2.6 2.2 3 4.6" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" /></>),
  user: (c) => (<><Circle cx={12} cy={8} r={3.8} stroke={c} strokeWidth={2} fill="none" /><Path d="M4.5 20c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" /></>),
  bell: (c) => (<><Path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15L6 16z" stroke={c} strokeWidth={2} strokeLinejoin="round" fill="none" /><Path d="M10 20.5a2.2 2.2 0 004 0" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" /></>),
  plus: (c) => <Path d="M12 5v14M5 12h14" stroke={c} strokeWidth={2.4} strokeLinecap="round" />,
  chevron: (c) => <Path d="M9 5l7 7-7 7" stroke={c} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  back: (c) => <Path d="M15 5l-7 7 7 7" stroke={c} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  share: (c) => (<><Path d="M12 3v12M7.5 7.5L12 3l4.5 4.5" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" /><Path d="M5 12v6.5A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5V12" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" /></>),
  chat: (c) => <Path d="M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v8a2.5 2.5 0 01-2.5 2.5H10l-4.5 3.5V17H6.5A2.5 2.5 0 014 14.5v-8z" stroke={c} strokeWidth={2} strokeLinejoin="round" fill="none" />,
  trophy: (c) => (<><Path d="M7 4h10v5a5 5 0 01-10 0V4z" stroke={c} strokeWidth={2} strokeLinejoin="round" fill="none" /><Path d="M7 6H4v1.5A3.5 3.5 0 007.3 11M17 6h3v1.5a3.5 3.5 0 01-3.3 3.5M12 14v3M8.5 20h7M10 17h4" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" /></>),
  check: (c) => <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={c} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  close: (c) => <Path d="M6 6l12 12M18 6L6 18" stroke={c} strokeWidth={2.2} strokeLinecap="round" />,
  filter: (c) => <Path d="M4 6h16M7 12h10M10 18h4" stroke={c} strokeWidth={2.2} strokeLinecap="round" />,
  clock: (c) => (<><Circle cx={12} cy={12} r={8.5} stroke={c} strokeWidth={2} fill="none" /><Path d="M12 7.5V12l3 2" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" /></>),
  search: (c) => (<><Circle cx={11} cy={11} r={6.5} stroke={c} strokeWidth={2} fill="none" /><Path d="M16 16l4 4" stroke={c} strokeWidth={2.2} strokeLinecap="round" /></>),
  map: (c) => <Path d="M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5V6.5zM9 4v13.5M15 6.5V20" stroke={c} strokeWidth={2} strokeLinejoin="round" fill="none" />,
  list: (c) => <Path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" stroke={c} strokeWidth={2.4} strokeLinecap="round" />,
  link: (c) => <Path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" stroke={c} strokeWidth={2} strokeLinecap="round" fill="none" />,
  edit: (c) => <Path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" stroke={c} strokeWidth={2} strokeLinejoin="round" fill="none" />,
  logout: (c) => <Path d="M14 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4M10 16l-4-4 4-4M6 12h10" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  send: (c) => <Path d="M4 12l16-8-6 16-2.5-6.5L4 12z" stroke={c} strokeWidth={2} strokeLinejoin="round" fill="none" />,
  shield: (c) => <Path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6l7-3z" stroke={c} strokeWidth={2} strokeLinejoin="round" fill="none" />,
  ball: (c) => (<><Circle cx={12} cy={12} r={8.5} stroke={c} strokeWidth={2} fill="none" /><Circle cx={9} cy={9} r={1.2} fill={c} /><Circle cx={14.5} cy={8.5} r={1.2} fill={c} /><Circle cx={12} cy={13} r={1.2} fill={c} /><Circle cx={8} cy={14.5} r={1.2} fill={c} /><Circle cx={15.5} cy={14} r={1.2} fill={c} /></>),
};

export function Icon({ name, size = 22, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {paths[name](color)}
    </Svg>
  );
}
