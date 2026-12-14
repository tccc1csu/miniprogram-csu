export function runtimeConfig(env=process.env,{local=false}={}) {
 const production=env.NODE_ENV==='production';
 const provider=env.DATABASE_PROVIDER||(production?'':env.DATABASE_URL?'postgres':'local');
 if(!['cloudbase-http','postgres','local'].includes(provider))throw new Error('Set DATABASE_PROVIDER explicitly to postgres or cloudbase-http in production');
 if(production&&(provider==='local'||local))throw new Error('Production cannot use local development storage');
 if(provider==='postgres'&&!env.DATABASE_URL)throw new Error('postgres requires DATABASE_URL');
 if(env.BACKGROUND_JOBS_ENABLED!==undefined&&!['true','false'].includes(env.BACKGROUND_JOBS_ENABLED))throw new Error('BACKGROUND_JOBS_ENABLED must be true or false');
 const poolMax=Number(env.DATABASE_POOL_MAX||5);
 if(!Number.isInteger(poolMax)||poolMax<1||poolMax>20)throw new Error('DATABASE_POOL_MAX must be 1..20');
 return {production,provider,poolMax,jobsEnabled:env.BACKGROUND_JOBS_ENABLED!=='false',url:local||provider==='local'?null:env.DATABASE_URL};
}
