import { Request, Response, NextFunction } from 'express';
import { ApiResponseBuilder, UserRole } from 'helper';
import { settingsDomain } from './settings.domain';
import { gamesDomain } from '../games/games.domain';

export class SettingsController {
  async getCasino(req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await settingsDomain.getCasinoSettings(req.user?.userId);
      // No public HTTP cache — settings include the theme, which the admin can change
      // at any time. The in-memory casinoSettingsMemCache on the server is enough.
      res.setHeader('Cache-Control', 'no-store');
      return res.json(ApiResponseBuilder.success(settings));
    } catch (error) {
      return next(error);
    }
  }

  /** Games of the Christmas section (inactive ones included) for the admin editor. */
  async getChristmasGames(req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await settingsDomain.getCasinoSettings(req.user?.userId);
      const games = await gamesDomain.getGamesByIds(settings.christmasPromo.gameIds);
      const isOwner = req.user?.role === UserRole.OWNER;
      return res.json(ApiResponseBuilder.success(isOwner ? games : games.map(g => ({ ...g, rtp: undefined }))));
    } catch (error) {
      return next(error);
    }
  }

  async updateCasino(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        return res.status(401).json(ApiResponseBuilder.error('UNAUTHORIZED', 'Authentication required'));
      }
      const settings = await settingsDomain.updateCasinoSettings(req.user.userId, req.body);
      return res.json(ApiResponseBuilder.success(settings));
    } catch (error) {
      return next(error);
    }
  }
}

export const settingsController = new SettingsController();
