'use strict';
require('./disposable-shop-learn.cjs')(process.env.WORKER_PG_URL,process.env.TEST_RUNTIME_DATABASE_URL);
process.env.DATABASE_URL=process.env.TEST_RUNTIME_DATABASE_URL;
const path=require('node:path'),Module=require('node:module'),file=path.resolve(__dirname,'../server.js');
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));
m._compile(require('./shop-learn-protected-fixture.cjs')()[file],file);
