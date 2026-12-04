import { Request, Response, NextFunction } from 'express';
import { supabase } from '../db/supabase.js';

export interface AuthenticatedRequest extends Request {
    user?: {
        id: string;
        email?: string;
        phone?: string;
    };
}

export const requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Missing or invalid authorization header' });
        }

        const token = authHeader.replace('Bearer ', '');

        const { data: { user }, error } = await supabase.auth.getUser(token);

        if (error || !user) {
            return res.status(401).json({ error: 'Invalid token' });
        }

        // Attach user to request
        req.user = {
            id: user.id,
            email: user.email,
            phone: user.phone
        };

        next();
    } catch (error) {
        console.error('Auth middleware error:', error);
        res.status(500).json({ error: 'Internal server error during authentication' });
    }
};

export interface RequestViewer {
    id: string;
    isAdmin: boolean;
}

/**
 * Who is calling a PUBLIC route, if anyone: verifies the bearer token when present and
 * returns null for anonymous callers or bad tokens (never throws, never answers 401).
 * Admin = app_metadata.role admin/super_admin (user_metadata is user-writable).
 */
export const resolveViewer = async (req: Request): Promise<RequestViewer | null> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    try {
        const { data: { user }, error } = await supabase.auth.getUser(header.slice('Bearer '.length));
        if (error || !user) return null;
        const role = user.app_metadata?.role;
        return { id: user.id, isAdmin: role === 'admin' || role === 'super_admin' };
    } catch {
        return null;
    }
};
