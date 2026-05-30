import { db, DEFAULT_TENANT_ID } from './db.js';
import { seedGlobalMasterData } from './seedGlobal.js';
import { seedTenantDefaults, bootstrapAdminIfNeeded } from './services/tenantService.js';

seedGlobalMasterData(db);
seedTenantDefaults(DEFAULT_TENANT_ID);
bootstrapAdminIfNeeded();

console.log('Seed abgeschlossen: globale SKR03-Konten & Steuersätze, Default-Mandant, Admin-Zugang.');
