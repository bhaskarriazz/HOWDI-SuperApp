import React from 'react';
import ReactDOM from 'react-dom/client';
import SchoolReviewApp from './SchoolReviewApp.jsx';

const container = document.getElementById('school-review-root');
if (container) {
  const root = ReactDOM.createRoot(container);
  root.render(
    <React.StrictMode>
      <SchoolReviewApp />
    </React.StrictMode>
  );
}
