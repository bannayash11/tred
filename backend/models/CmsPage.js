import { DataTypes } from 'sequelize';
import { sequelize } from '../utils/sequelize.js';
import { applyMongoCompat, uuidPk } from './_modelHelpers.js';

export const CmsPage = sequelize.define(
  'CmsPage',
  {
    id: uuidPk,
    slug: {
      type: DataTypes.ENUM('privacy-policy', 'terms-and-conditions', 'faq'),
      allowNull: false,
      unique: true
    },
    title: { type: DataTypes.STRING(255), allowNull: false },
    content: { type: DataTypes.TEXT('long'), allowNull: false, defaultValue: '' },
    faqItems: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    isPublished: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
  },
  {
    tableName: 'cms_pages',
    timestamps: true
  }
);

applyMongoCompat(CmsPage, ['faqItems']);
