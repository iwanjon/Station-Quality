// Every model and the relations between them. Import models from here, so relations are set up.
import sequelize from '../config/database.js';
import { Provinsi, Upt, Jaringan } from './reference.models.js';
import {
  Stasiun, StasiunHistory, Availability, LatencyHistory, Document, MetadataXmlPath,
} from './station.models.js';
import { Role, Permission, RolePermission, User, RefreshToken } from './user.models.js';

// `constraints: false`: foreign keys are created by the migrations, not derived from these.
const relate = (child, parent, foreignKey, as) =>
  child.belongsTo(parent, { foreignKey, as, constraints: false });

relate(Stasiun, Provinsi, 'provinsi_id', 'provinsiRef');
relate(Stasiun, Upt, 'upt_id', 'uptRef');
relate(Stasiun, Jaringan, 'jaringan_id', 'jaringanRef');
relate(StasiunHistory, Stasiun, 'stasiun_id', 'station');
relate(Availability, Stasiun, 'stasiun_id', 'station');
relate(Document, Stasiun, 'stasiun_id', 'station');
relate(User, Role, 'role_id', 'role');
relate(User, Upt, 'upt_id', 'upt');
relate(RolePermission, Role, 'role_id', 'role');
relate(RolePermission, Permission, 'permission_id', 'permission');
relate(RefreshToken, User, 'user_id', 'user');

export {
  sequelize,
  Provinsi, Upt, Jaringan,
  Stasiun, StasiunHistory, Availability, LatencyHistory, Document, MetadataXmlPath,
  Role, Permission, RolePermission, User, RefreshToken,
};
