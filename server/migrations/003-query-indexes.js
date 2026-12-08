// Indexes for the two date range queries, so they stop reading whole tables:
// the 7-day latency report and the daily availability task.
const INDEXES = [
  { table: 'latency_history', fields: ['recorded_at'], name: 'idx_latency_history_recorded_at' },
  { table: 'availability', fields: ['tanggal'], name: 'idx_availability_tanggal' },
];

const hasIndex = async (queryInterface, table, name) =>
  (await queryInterface.showIndex(table)).some((index) => index.name === name);

export async function up({ context: queryInterface }) {
  for (const { table, fields, name } of INDEXES) {
    if (!(await hasIndex(queryInterface, table, name))) {
      await queryInterface.addIndex(table, fields, { name });
    }
  }
}

export async function down({ context: queryInterface }) {
  for (const { table, name } of INDEXES) {
    if (await hasIndex(queryInterface, table, name)) {
      await queryInterface.removeIndex(table, name);
    }
  }
}
