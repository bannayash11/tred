import { DataTypes } from 'sequelize';
import { sequelize } from '../utils/sequelize.js';
import { applyMongoCompat, uuidPk } from './_modelHelpers.js';

export const Payment = sequelize.define(
  'Payment',
  {
    id: uuidPk,
    userId: { type: DataTypes.CHAR(36), allowNull: true },
    customerDetails: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: () => ({ name: '', email: '', phone: '' })
    },
    orderId: { type: DataTypes.STRING(128), allowNull: false, unique: true },
    paymentId: { type: DataTypes.STRING(128), allowNull: true },
    signature: { type: DataTypes.STRING(512), allowNull: true },
    amount: { type: DataTypes.INTEGER, allowNull: false },
    currency: { type: DataTypes.STRING(8), allowNull: false, defaultValue: 'INR' },
    status: {
      type: DataTypes.ENUM('created', 'pending', 'paid', 'failed'),
      allowNull: false,
      defaultValue: 'created'
    },
    gateway: {
      type: DataTypes.ENUM('razorpay', 'utr'),
      allowNull: false,
      defaultValue: 'razorpay'
    },
    paymentMethod: { type: DataTypes.STRING(64), allowNull: true },
    utr: { type: DataTypes.STRING(128), allowNull: true },
    failureReason: { type: DataTypes.TEXT, allowNull: true },
    adminNote: { type: DataTypes.STRING(500), allowNull: true },
    reviewedBy: { type: DataTypes.CHAR(36), allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
    planId: { type: DataTypes.STRING(64), allowNull: true },
    planName: { type: DataTypes.STRING(128), allowNull: true },
    membershipActivated: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    pendingByokCipher: { type: DataTypes.TEXT('long'), allowNull: true }
  },
  {
    tableName: 'payments',
    timestamps: true,
    defaultScope: {
      attributes: { exclude: ['pendingByokCipher'] }
    },
    indexes: [
      { fields: ['userId'] },
      { fields: ['status'] },
      { fields: ['gateway'] },
      { fields: ['paymentId'] },
      { fields: ['planId'] },
      { fields: ['membershipActivated'] },
      { fields: ['createdAt'] },
      { fields: ['utr'], unique: true, name: 'payments_utr_unique' }
    ]
  }
);

applyMongoCompat(Payment, ['customerDetails']);
