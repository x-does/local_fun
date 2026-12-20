export const options = [
  ["Paint", "Mint", "Coral", "Violet"],
  ["Rear wing", "Flat", "Swept", "Gull"],
  ["Stripes", "Solo", "Twin", "Triple"],
  ["Helmet", "Pearl", "Sunset", "Ocean"],
  ["Visor", "Ice", "Gold", "Rose"],
  ["Headgear", "Classic", "Cat ears", "Fin"],
] as const;
export const paints = ["#40f7df", "#ff7655", "#aa91ff"];
export const helmets = ["#fff1cd", "#ff983e", "#389aff"];
export const visors = ["#54eeff", "#ffd34d", "#ff6fb7"];
export const botNames = ["Pip", "Moss", "Echo", "Volt", "Luna", "Rook", "Koi"];

// Six base-three digits keep each driver's entire design in one snapshot field.
export const designCount = 3 ** options.length;
export function validDesign(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < designCount;
}
export const parts = (code: number) => options.map((_, i) => Math.floor(code / 3 ** i) % 3);
export const botDesigns = () => botNames.map((_, i) => ((i + 1) * 157) % designCount);
