import mongoose from 'mongoose';
import {getAuth} from 'firebase-admin/auth';
import {app} from '../config/firebase.js';
import User from '../models/user.models.js';
import redis from '../../../shared/redis/redis.js';
import { createSessionStore } from '../../../shared/session/sessionStore.js';

const { saveSession, deleteSession } = createSessionStore(mongoose, redis);

const getCookieOptions = () => {
    const isProd =
        process.env.NODE_ENV === 'production' ||
        Boolean(process.env.RENDER) ||
        (process.env.FRONTEND_URL || '').startsWith('https://');

    return {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
    };
};

export const login = async (req, res) => {
    try {
        const { token} = req.body;
        const decodedToken = await getAuth(app).verifyIdToken(token);
        let user = await User.findOne({ firebaseUid: decodedToken.uid });
        if (!user) {
           user=await User.create({ firebaseUid: decodedToken.uid, 
            name: decodedToken.name,
            email: decodedToken.email,
            avatar: decodedToken.picture
        });
        }


       const sessionId=crypto.randomUUID();
      
       await saveSession(sessionId, {
        userId: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar
       }, 7 * 24 * 60 * 60); // Store session in Redis + MongoDB fallback for 7 days

       res.cookie('session', sessionId, getCookieOptions());
       return res.status(200).json({ message: "Login successful", user });
    } catch (error) {
        console.error("Error during login:", error);
        res.status(500).json({ message: "Internal server error" });
    }
    
};

export const logout = async (req, res) => {
    try {
       const sessionId = req.cookies?.session
       if (sessionId) {
           await deleteSession(sessionId);
       }

       const { maxAge, ...clearOpts } = getCookieOptions();
       res.clearCookie('session', clearOpts);
         return res.status(200).json({ message: "Logout successful" });
    }
    catch (error) {
        return res.status(500).json({ message: "Internal server error" });
        
    }
}