import axe from 'axe-core';

// Returns the list of accessibility problems axe finds inside a container.
export async function checkAccessibility(container) {
  const results = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations.map((violation) => ({
    rule: violation.id,
    help: violation.help,
    nodes: violation.nodes.map((node) => node.html),
  }));
}