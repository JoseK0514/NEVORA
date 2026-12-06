import {centralBillingApiOrigin} from './src/lib/commerce/central-billing-config';
import type { NextConfig } from "next";
import {nativeContentSecurityPolicy} from './src/lib/native-shell/security';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_NEVORA_RELEASE_PROFILE: process.env.NEXT_PUBLIC_NEVORA_RELEASE_PROFILE ?? "first",
    NEXT_PUBLIC_NEVORA_ENGLISH_ONLY: process.env.NEXT_PUBLIC_NEVORA_ENGLISH_ONLY ??
      String(process.env.VERCEL_GIT_COMMIT_REF === 'nevora-release-ready'),
  },
  devIndicators: false,
  // The build cache retains original sources, including erased local-only code.
  // Keep production artifacts free of that source material as well as bundles.
  experimental: { turbopackFileSystemCacheForBuild: false },
  logging: {incomingRequests: {ignore: [/^\/api\/calendar\//, /^\/(?:api\/auth\/)?activate(?:[/?]|$)/]}},
  async rewrites(){
    return [{source:'/v1/:path*',destination:'/api/billing/v1/:path*'},{source:'/internal/:path*',destination:'/api/billing/internal/:path*'},{source:'/webhooks/stripe',destination:'/api/billing/webhooks/stripe'}];
  },
  async headers() {
    const portal = ["/fuel-portal-sw.js", "/fuel-portal.webmanifest"].map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        ...(source.endsWith(".js") ? [{ key: "Content-Type", value: "application/javascript; charset=utf-8" }] : []),
      ],
    }));
    const clocker = ["/clocker/:path*", "/app/settings/clocker/:path*", "/api/clocker/:path*", "/forgot-access", "/reset-access", "/app/account-recovery", "/app/clocker-recovery"].map(source => ({
      source,
      headers: [
        { key: "Cache-Control", value: "no-store, private" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    }));
    const activation = ['/activate', '/api/auth/activate'].map(source => ({
      source,
      headers: [
        {key:'Cache-Control',value:'no-store, private'},
        {key:'Referrer-Policy',value:'no-referrer'},
        {key:'X-Content-Type-Options',value:'nosniff'},
        {key:'X-Frame-Options',value:'DENY'},
        {key:'Content-Security-Policy',value:[
          "default-src 'self'", "script-src 'self' 'unsafe-inline'"+(process.env.NODE_ENV==='development'?" 'unsafe-eval'":''),
          "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", "connect-src 'self'",
          "form-action 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
        ].join('; ')},
      ],
    }));
    // Restrictive renderer profile only; a marker never grants account access.
    // Keep this after narrower routes so their policies cannot weaken it.
    const native = {
      source: '/:path*',
      has: [{type: 'header' as const, key: 'user-agent', value: '.*(?:^|\\s)NEVORA-Native/(?:iOS|Android)/1(?:\\s.*|$)'}],
      headers: [
        {key: 'Content-Security-Policy', value: nativeContentSecurityPolicy(process.env.NODE_ENV === 'development')},
        {key: 'Cache-Control', value: 'no-store, private'},
        {key: 'Referrer-Policy', value: 'no-referrer'},
        {key: 'X-Content-Type-Options', value: 'nosniff'},
      ],
    };
    const billingApi=centralBillingApiOrigin(process.env);
    const centralBilling=['/pages/plans','/pages/nevora-billing','/pages/nevora-billing-return','/pages/es-facturacion','/pages/es-pago'].map(source=>({source,headers:[
      {key:'Cache-Control',value:'no-store, private'},
      {key:'Referrer-Policy',value:'no-referrer'},
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'X-Frame-Options',value:'DENY'},
      {key:'Content-Security-Policy',value:["default-src 'self'","script-src 'self' 'unsafe-inline'"+(process.env.NODE_ENV==='development'?" 'unsafe-eval'":''),"style-src 'self' 'unsafe-inline'","img-src 'self' data:","font-src 'self'","connect-src 'self'"+(billingApi?' '+billingApi:''),"form-action 'self'","base-uri 'none'","object-src 'none'","frame-ancestors 'none'"].join('; ')},
    ]}));
    return [...portal, ...clocker, ...activation, ...centralBilling, native];
  },
};

export default nextConfig;
