export interface Facet {
  id: string;
  label: string;
  pattern: RegExp;
}

export const MACHINE_TYPES: readonly Facet[] = [
  {
    id: "propulsion",
    label: "Rocket & jet engines",
    pattern: /\b(rocket|jet|engine|nozzle|combustor|combustion|thruster|propulsion)s?\b/,
  },
  {
    id: "turbomachinery",
    label: "Pumps & turbines",
    pattern: /\b(pump|turbopump|turbine|compressor|blower)s?\b/,
  },
  {
    id: "drives",
    label: "Gearboxes & drives",
    pattern: /\b(gearbox|gearboxes|reducer|transmission|planetary|drivetrain|gear|pinion)s?\b/,
  },
  {
    id: "robotics",
    label: "Robots & automation",
    pattern: /\b(robot|robotic|robotics|manipulator|gripper|actuator|cnc)s?\b/,
  },
  {
    id: "heavy",
    label: "Tunnelling & heavy industry",
    pattern: /\b(tunnel|tunnelling|boring machine|crane|excavator|crusher|press|mining|tower)s?\b/,
  },
  {
    id: "aerospace",
    label: "Aircraft & spacecraft",
    pattern: /\b(aircraft|airframe|spacecraft|satellite|launcher|rover|drone|wing)s?\b/,
  },
];

export const OTHER_MACHINE: Facet = { id: "other", label: "Other machines", pattern: /(?!)/ };

export const PART_KINDS: readonly Facet[] = [
  { id: "gears", label: "Gears", pattern: /\b(gear|gears|pinion|pinions|sprocket|sprockets)\b/ },
  { id: "bearings", label: "Bearings", pattern: /\b(bearing|bearings|bushing|bushings)\b/ },
  { id: "shafts", label: "Shafts & couplings", pattern: /\b(shaft|shafts|coupling|couplings)\b/ },
  {
    id: "blades",
    label: "Blades & impellers",
    pattern: /\b(blade|blades|blisk|impeller|impellers|inducer|rotor|rotors|stator|stators)\b/,
  },
  {
    id: "housings",
    label: "Housings & casings",
    pattern: /\b(housing|housings|casing|casings|volute|manifold|manifolds)\b/,
  },
  { id: "seals", label: "Seals", pattern: /\b(seal|seals|gasket|gaskets|o-ring|o-rings)\b/ },
  {
    id: "fasteners",
    label: "Fasteners",
    pattern: /\b(fastener|fasteners|bolt|bolts|screw|screws|nut|nuts)\b/,
  },
  {
    id: "frames",
    label: "Frames & mounts",
    pattern: /\b(frame|frames|bracket|brackets|mount|mounts|flange|flanges)\b/,
  },
];

export function machineTypeOf(title: string, details: string): string {
  for (const text of [title.toLowerCase(), details.toLowerCase()]) {
    const found = MACHINE_TYPES.find((type) => type.pattern.test(text));
    if (found) return found.id;
  }
  return OTHER_MACHINE.id;
}

export function partKindsOf(text: string): string[] {
  const haystack = text.toLowerCase();
  return PART_KINDS.filter((kind) => kind.pattern.test(haystack)).map((kind) => kind.id);
}
