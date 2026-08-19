export function parseQuickLog(input, projectNames) {
  const idx = input.indexOf(':');
  if (idx === -1) return null;
  const namePart = input.slice(0, idx).trim();
  const updatePart = input.slice(idx + 1).trim();
  if (!namePart || !updatePart) return null;
  const match = projectNames.find(n => n.toLowerCase() === namePart.toLowerCase());
  if (!match) return null;
  return { projectName: match, update: updatePart };
}
