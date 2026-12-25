import Elysia from 'elysia';
import { loadConfig } from '../../libs';
import xAdminHandlers from './handlers';

const config = await loadConfig('admin');

export default config.service.enabled
  ? new Elysia()
  : xAdminHandlers;
