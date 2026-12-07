import { DataTypes } from 'sequelize';
import bcrypt from 'bcryptjs';
import { sequelize } from '../utils/sequelize.js';
import { applyMongoCompat, uuidPk } from './_modelHelpers.js';

const defaultSubscription = () => ({
  status: 'expired',
  plan: 'No Active Plan',
  planId: null,
  mode: 'server',
  byokGranted: false,
  expiresAt: new Date(Date.now() - 60_000).toISOString()
});

const defaultByok = () => ({
  provider: null,
  status: 'none',
  connectedAt: null,
  lastValidatedAt: null,
  uccMasked: null,
  mobileMasked: null,
  consumerKeyMasked: null,
  secretsCipher: null,
  sessionCipher: null,
  lastError: null
});

export const User = sequelize.define(
  'User',
  {
    id: uuidPk,
    name: { type: DataTypes.STRING(255), allowNull: false },
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
      set(v) {
        this.setDataValue('email', String(v || '').toLowerCase().trim());
      }
    },
    password: { type: DataTypes.STRING(255), allowNull: false },
    role: {
      type: DataTypes.ENUM('user', 'subadmin', 'admin'),
      allowNull: false,
      defaultValue: 'user'
    },
    dateOfBirth: { type: DataTypes.DATE, allowNull: true },
    isAdultConfirmed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    twoFactorEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    twoFactorSecret: { type: DataTypes.STRING(255), allowNull: true },
    activeSessions: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    securityLogs: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    subscription: { type: DataTypes.JSON, allowNull: false, defaultValue: defaultSubscription },
    byok: { type: DataTypes.JSON, allowNull: false, defaultValue: defaultByok },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
  },
  {
    tableName: 'users',
    updatedAt: false,
    defaultScope: {
      attributes: { exclude: ['password'] }
    }
  }
);

applyMongoCompat(User, ['activeSessions', 'securityLogs', 'subscription', 'byok']);

User.beforeCreate(async (user) => {
  if (user.password && !String(user.password).startsWith('$2')) {
    user.password = await bcrypt.hash(user.password, await bcrypt.genSalt(10));
  }
  if (!user.subscription) user.subscription = defaultSubscription();
  if (!user.byok) user.byok = defaultByok();
  if (!user.activeSessions) user.activeSessions = [];
  if (!user.securityLogs) user.securityLogs = [];
});

User.beforeUpdate(async (user) => {
  if (user.changed('password') && user.password && !String(user.password).startsWith('$2')) {
    user.password = await bcrypt.hash(user.password, await bcrypt.genSalt(10));
  }
});

User.prototype.comparePassword = async function comparePassword(candidatePassword) {
  let hash = this.getDataValue('password');
  if (!hash) {
    const full = await User.unscoped().findByPk(this.id, { attributes: ['id', 'password'] });
    hash = full?.password;
  }
  if (!hash) return false;
  return bcrypt.compare(candidatePassword, hash);
};
