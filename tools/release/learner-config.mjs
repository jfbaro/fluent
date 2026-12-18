/** The class belongs to this Worker. Staging and production never share a namespace. */
export function bindLearnerStore(config) {
  config.durable_objects ??= { bindings: [] };
  const bindings = config.durable_objects.bindings;
  const binding = bindings.find((b) => b.name === 'LEARNERS');
  if (binding && (binding.class_name !== 'LearnerStore' || binding.script_name))
    throw Error('Unexpected learner binding');
  if (!binding) bindings.push({ name: 'LEARNERS', class_name: 'LearnerStore' });
  config.migrations ??= [];
  if (!config.migrations.some((m) => m.tag === 'learner-v1'))
    config.migrations.push({ tag: 'learner-v1', new_sqlite_classes: ['LearnerStore'] });
}
