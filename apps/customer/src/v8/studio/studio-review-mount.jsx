import React from 'react';
import ReactDOM from 'react-dom/client';
import ProductStudioV11 from './index.jsx';

const container = document.getElementById('studio-review-root');
if (container) {
  const root = ReactDOM.createRoot(container);
  root.render(
    <React.StrictMode>
      <ProductStudioV11 />
    </React.StrictMode>
  );
}
