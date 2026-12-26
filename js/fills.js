// The things that can go inside or behind the person.
export const BUILTIN = [
  { id: 'static', name: 'TV static', kind: 'static' }, { id: 'ink', name: 'Ink', kind: 'ink' }, { id: 'red', name: 'Red', kind: 'colour', c1: [226, 66, 50] }, { id: 'cream', name: 'Paper', kind: 'colour', c1: [246, 232, 204] }, { id: 'black', name: 'Black', kind: 'colour', c1: [22, 19, 22] },
  { id: 'dots', name: 'Dots', kind: 'dots', c1: [30, 34, 60], c2: [250, 201, 75] }, { id: 'stripes', name: 'Stripes', kind: 'stripes', c1: [226, 80, 60], c2: [248, 233, 205] },
];
/** Which fill is showing at time t when several are picked. */
export const pick = (list, t, swap) => list.length ? list[Math.floor(t / swap + 1e-4) % list.length] : null;
