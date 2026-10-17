import { clerkClient, getAuth } from "@clerk/express";
import prisma from "../configs/prisma.js";

const DEFAULT_ADMIN_EMAILS = "admin@venturehub.com,chaiss917@gmail.com,neerajchowdary1@gmail.com";
const normalizeEmail = (email) => (email || "").trim().toLowerCase();

const getUserEmails = (user) => {
    const emails = new Set();

    if (user?.primaryEmailAddress?.emailAddress) {
        emails.add(normalizeEmail(user.primaryEmailAddress.emailAddress));
    }

    if (Array.isArray(user?.emailAddresses)) {
        user.emailAddresses.forEach((emailAddress) => {
            if (emailAddress?.emailAddress) {
                emails.add(normalizeEmail(emailAddress.emailAddress));
            }
        });
    }

    return [...emails];
};

export const protect = async (req, res, next) => {
    try {
        const { userId, has } = getAuth(req);

        if (!userId) {
            return res.status(401).json({ message: "Unauthorized" });
        }

        const hasPremiumPlan = has ? await has({ plan: 'premium' }) : false;
        req.plan = hasPremiumPlan ? 'premium' : 'free';

        return next();
    } catch (error) {
        console.log(error);
        return res.status(401).json({ message: "Unauthorized" });
    }
};

export const protectAdmin = async (req, res, next) => {
    try {
        const { userId, sessionClaims } = getAuth(req);

        if (!userId) {
            return res.status(401).json({ message: "Unauthorized" });
        }

        const adminEmails = (process.env.ADMIN_EMAILS || DEFAULT_ADMIN_EMAILS)
            .split(",")
            .map(normalizeEmail)
            .filter(Boolean);

        // 1. Direct session claims check
        const tokenEmail = normalizeEmail(sessionClaims?.email || sessionClaims?.primary_email);
        if (tokenEmail && adminEmails.includes(tokenEmail)) {
            return next();
        }

        // 2. Query Clerk or fallback to database user
        let userEmails = [];
        try {
            const user = await clerkClient.users.getUser(userId);
            userEmails = getUserEmails(user);
        } catch (clerkErr) {
            console.warn("Clerk getUser API fetch error, checking local DB:", clerkErr.message);
            const dbUser = await prisma.user.findUnique({ where: { id: userId } });
            if (dbUser?.email) {
                userEmails.push(normalizeEmail(dbUser.email));
            }
        }

        const isAdmin = userEmails.some((email) => adminEmails.includes(email));

        if (!isAdmin) {
            return res.status(401).json({ message: "Unauthorized" });
        }

        return next();
    } catch (error) {
        console.log("protectAdmin error:", error);
        return res.status(401).json({ message: "Unauthorized" });
    }
};
