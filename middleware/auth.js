const jwt = require("jsonwebtoken");

const JWT_SECRET =
  process.env.JWT_SECRET;

function auth(req, res, next) {
  try {
    const authHeader =
      req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message:
          "غير مصرح",
      });
    }

    const token =
      authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message:
          "التوكن مفقود",
      });
    }

    const decoded =
      jwt.verify(
        token,
        JWT_SECRET
      );

    req.user = decoded;

    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message:
        "توكن غير صالح",
    });
  }
}

module.exports = {
  auth,
  JWT_SECRET,
};
function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "غير مصرح",
      });
    }

    if (req.user.role !== role) {
      return res.status(403).json({
        success: false,
        message: "ليس لديك صلاحية",
      });
    }

    next();
  };
}

module.exports = {
  auth,
  requireRole,
  JWT_SECRET,
};