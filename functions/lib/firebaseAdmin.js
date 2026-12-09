"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.storage = exports.auth = exports.db = void 0;
exports.requireAuthenticated = requireAuthenticated;
exports.requireAdmin = requireAdmin;
exports.requireFormsAdmin = requireFormsAdmin;
const admin = __importStar(require("firebase-admin"));
const https_1 = require("firebase-functions/v2/https");
if (!admin.apps.length) {
    admin.initializeApp();
}
exports.db = admin.firestore();
exports.auth = admin.auth();
exports.storage = admin.storage();
async function requireAuthenticated(request) {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Authentication is required.");
    }
    const uid = request.auth.uid;
    const tokenRole = request.auth.token.role;
    if (tokenRole) {
        return { uid, role: tokenRole };
    }
    const roleDoc = await exports.db.collection("user_roles").doc(uid).get();
    const role = roleDoc.data()?.role ?? null;
    return { uid, role };
}
async function requireAdmin(request) {
    const { uid, role } = await requireAuthenticated(request);
    if (role !== "admin") {
        throw new https_1.HttpsError("permission-denied", "Only Admin users can perform this action.");
    }
    return uid;
}
async function requireFormsAdmin(request) {
    const { uid, role } = await requireAuthenticated(request);
    if (role === "admin")
        return uid;
    const faDoc = await exports.db.collection("form_admins").doc(uid).get();
    if (!faDoc.exists) {
        throw new https_1.HttpsError("permission-denied", "Forms administrator privileges required.");
    }
    return uid;
}
//# sourceMappingURL=firebaseAdmin.js.map