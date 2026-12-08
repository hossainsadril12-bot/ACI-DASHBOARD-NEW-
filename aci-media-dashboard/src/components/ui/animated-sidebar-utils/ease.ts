// Easing and springs for the animated sidebar (the supplied component imported these; they were not supplied).
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;
export const SPRING_LAYOUT = { type: "spring", stiffness: 500, damping: 40, mass: 0.8 } as const;
export const SPRING_PRESS = { type: "spring", stiffness: 600, damping: 32 } as const;
