/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "ce67e4e40a130bc6f17b6e5d87ec6317"
  }, {
    "url": "pwa-512x512.png",
    "revision": "23ff0953bfc225d0c3a39a140d921250"
  }, {
    "url": "pwa-192x192.png",
    "revision": "a185ebb970482e0fdfde2a5ca6b2605b"
  }, {
    "url": "index.html",
    "revision": "35770757d7e4eee6fc17c90f090f7250"
  }, {
    "url": "icon.svg",
    "revision": "f7be00eff26ac7661829ca19029bc72e"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "90aa821a20ca4c38d40639268e3640bd"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/pdf.worker.min-CIqJB0yW.mjs",
    "revision": null
  }, {
    "url": "assets/index-ClAMxs0m.css",
    "revision": null
  }, {
    "url": "assets/index-Bp0ojXm4.js",
    "revision": null
  }, {
    "url": "assets/aistudio/Gemini_Generated_Image_26m46o26m46o26m4_0bee538e.jpeg",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "90aa821a20ca4c38d40639268e3640bd"
  }, {
    "url": "pwa-192x192.png",
    "revision": "a185ebb970482e0fdfde2a5ca6b2605b"
  }, {
    "url": "pwa-512x512.png",
    "revision": "23ff0953bfc225d0c3a39a140d921250"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "ce67e4e40a130bc6f17b6e5d87ec6317"
  }, {
    "url": "assets/aistudio/Gemini_Generated_Image_26m46o26m46o26m4_0bee538e.jpeg",
    "revision": "256012ab734765442d5b352a0eaae7cf"
  }, {
    "url": "manifest.webmanifest",
    "revision": "116c14ac2a63d78417e64fd429ac6808"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html")));

}));
