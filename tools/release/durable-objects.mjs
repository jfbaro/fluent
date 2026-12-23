/**
 * The Worker's Durable Objects: one store for each account (0234) and the one object that adds up usage (0570). The
 * classes belong to this Worker, so staging and production never share an object.
 */
const OBJECTS = [
  { name: 'LEARNERS', class_name: 'LearnerStore', tag: 'learner-v1' },
  { name: 'USAGE_TALLY', class_name: 'UsageTally', tag: 'usage-v1' }
];

/** Adds each binding, and the migration that creates its class, to a site's configuration unless it has them */
export function bindDurableObjects(config) {
  config.durable_objects ??= { bindings: [] };
  config.migrations ??= [];
  const { bindings } = config.durable_objects;
  for (const { name, class_name, tag } of OBJECTS) {
    const binding = bindings.find((b) => b.name === name);
    if (binding && (binding.class_name !== class_name || binding.script_name))
      throw Error(`Unexpected binding for ${name}`);
    if (!binding) bindings.push({ name, class_name });
    if (!config.migrations.some((m) => m.tag === tag))
      config.migrations.push({ tag, new_sqlite_classes: [class_name] });
  }
}
