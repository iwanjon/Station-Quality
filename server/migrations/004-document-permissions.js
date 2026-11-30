// Permissions for changing station documents, which had none. Existing rows are left alone.
// No role receives them here; administrators pass every check without them.
const PERMISSIONS = [
  { permission_name: 'station_document:upload', description: 'Upload documents for a station' },
  { permission_name: 'station_document:update', description: 'Edit the description of a station document' },
  { permission_name: 'station_document:delete', description: 'Delete station documents' },
];

export async function up({ context: queryInterface }) {
  await queryInterface.bulkInsert('permissions', PERMISSIONS, { ignoreDuplicates: true });
}

export async function down({ context: queryInterface }) {
  await queryInterface.bulkDelete('permissions', {
    permission_name: PERMISSIONS.map((p) => p.permission_name),
  });
}
