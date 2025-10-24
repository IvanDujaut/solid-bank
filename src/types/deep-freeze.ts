export function deepFreeze<T>(obj: T): T {
  if (obj === null || typeof obj !== "object") return obj;
  // Congelar primero este nivel
  Object.freeze(obj);
  // Recorrer propiedades y congelar recursivo
  for (const key of Object.getOwnPropertyNames(obj)) {
    const val = (obj as any)[key];
    // Evitar recursión infinita con objetos ya congelados
    if (val && (typeof val === "object" || typeof val === "function") && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}