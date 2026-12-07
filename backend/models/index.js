import { sequelize } from '../utils/sequelize.js';
import { User } from './User.js';
import { Payment } from './Payment.js';
import { Settings } from './Settings.js';
import { CmsPage } from './CmsPage.js';
import { SeoPage } from './SeoPage.js';
import { OpeningMomentumDailySnapshot } from './OpeningMomentumDailySnapshot.js';

export {
  sequelize,
  User,
  Payment,
  Settings,
  CmsPage,
  SeoPage,
  OpeningMomentumDailySnapshot
};

export async function syncModels({ alter = true } = {}) {
  await sequelize.sync({ alter });
}
