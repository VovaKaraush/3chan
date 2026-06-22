import jwt from 'jsonwebtoken';
import 'dotenv/config';

function authenticateToken(req, res, next) {
    const token = req.cookies && req.cookies.token;
    if (!token) return res.status(401).json({ success: false, message: 'Connexion requise' });

    jwt.verify(token, process.env.JWT_AUTH_KEY, (err, decoded) => {
        if (err) return res.status(403).json({ success: false, message: 'Token invalide ou expiré' });
        req.user = decoded;
        next();
    });
}

function optionalAuth(req, res, next) {
    const token = req.cookies && req.cookies.token;
    if (!token) { req.user = null; return next(); }
    jwt.verify(token, process.env.JWT_AUTH_KEY, (err, decoded) => {
        req.user = err ? null : decoded;
        next();
    });
}

export { authenticateToken, optionalAuth };
