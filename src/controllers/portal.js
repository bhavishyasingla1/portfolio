/**
 * Portal Controller
 * Manages view transitions and top-level user interactions.
 */

import { ExperienceStage } from './stage.js';
import { AppRouter } from './router.js';
import { initProjects } from '../ui/projects.js';

export class PortalController {
  constructor() {
    this.body = document.body;
    this.landingPanel = document.getElementById('view-landing');
    this.selectorPanel = document.getElementById('view-selector');
    this.projectsPanel = document.getElementById('view-projects');
    this.subPanels = [this.selectorPanel, this.projectsPanel].filter(Boolean);
    this.heroVideo = document.getElementById('hero-video');

    this.stage = new ExperienceStage({
      stage: document.getElementById('experience-stage'),
      container: document.getElementById('iframe-container'),
      title: document.getElementById('stage-title'),
      loading: document.getElementById('stage-loading')
    });

    this.projects = initProjects();
    this.router = new AppRouter(this);
    this.bindEvents();
  }

  start() {
    this.router.handleRoute(true);
  }

  bindEvents() {
    // Brand link returns to home smoothly without full page reload
    const brandLink = document.getElementById('brand-link');
    if (brandLink) {
      brandLink.addEventListener('click', (e) => {
        e.preventDefault();
        if (this.stage.isActive()) {
          this.stage.close();
        }
        this.showLanding(true);
      });
    }

    // Explore CTA click
    const btnExplore = document.getElementById('btn-explore');
    if (btnExplore) {
      btnExplore.addEventListener('click', (e) => {
        e.preventDefault();
        this.showSelector(true);
      });
    }

    // Explore Projects CTA click
    const btnProjects = document.getElementById('btn-projects');
    if (btnProjects) {
      btnProjects.addEventListener('click', (e) => {
        e.preventDefault();
        this.showProjects(true);
      });
    }

    // Back buttons (worlds selector and projects index)
    ['btn-selector-back', 'btn-projects-back'].forEach((id) => {
      const btnBack = document.getElementById(id);
      if (btnBack) {
        btnBack.addEventListener('click', (e) => {
          e.preventDefault();
          this.showLanding(true);
        });
      }
    });

    // Experience links
    const expLinks = document.querySelectorAll('.experience-link');
    expLinks.forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const expId = link.dataset.experience;
        if (expId) {
          this.openExperience(expId, true);
        }
      });
    });

    // Exit stage button
    const btnExitStage = document.getElementById('btn-exit-stage');
    if (btnExitStage) {
      btnExitStage.addEventListener('click', (e) => {
        e.preventDefault();
        this.closeExperience();
      });
    }

    // Keyboard support: Escape exits stage or selector
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.projects.isOpen()) {
          this.projects.close();
        } else if (this.stage.isActive()) {
          this.closeExperience();
        } else if (this.body.classList.contains('mode-selector')) {
          this.showLanding(true);
        }
      }
    });

    // Message listener for iframe exit control
    window.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'EXIT_EXPERIENCE') {
        this.closeExperience();
      }
    });
  }

  showLanding(updateHistory = true) {
    this.stage.close();
    this.projects.close();
    clearTimeout(this.subPanelTimer);
    this.body.classList.remove('mode-selector');

    this.subPanels.forEach((panel) => {
      panel.classList.remove('is-active');
      panel.setAttribute('aria-hidden', 'true');
    });

    this.landingPanel.classList.remove('is-exiting');
    this.landingPanel.classList.add('is-active');
    this.landingPanel.setAttribute('aria-hidden', 'false');

    if (this.heroVideo) {
      this.heroVideo.play().catch(() => {});
    }

    if (updateHistory) {
      this.router.navigateToLanding();
    }
  }

  showSelector(updateHistory = true) {
    this.showSubPanel(this.selectorPanel);
    this.prefetchWorldAssets();

    if (updateHistory) {
      this.router.navigateToSelector();
    }
  }

  showProjects(updateHistory = true) {
    this.showSubPanel(this.projectsPanel);

    if (updateHistory) {
      this.router.navigateToProjects();
    }
  }

  /**
   * Warm the HTTP cache with the Infinite World avatar while the visitor is
   * still choosing, so the character is ready the moment the world opens.
   */
  prefetchWorldAssets() {
    if (this.didPrefetchWorld) return;
    this.didPrefetchWorld = true;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = '/world/models/player.glb';
    link.as = 'fetch';
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);

    // Also fetch each world's page ahead of the click, so opening one starts on its 3D files straight away
    ['/room/', '/world/', '/folio/'].forEach((href) => {
      const doc = document.createElement('link');
      doc.rel = 'prefetch';
      doc.href = href;
      doc.as = 'document';
      document.head.appendChild(doc);
    });
  }

  showSubPanel(targetPanel) {
    this.stage.close();
    this.body.classList.add('mode-selector');

    if (this.heroVideo) {
      this.heroVideo.pause();
    }

    this.landingPanel.classList.add('is-exiting');
    this.landingPanel.classList.remove('is-active');
    this.landingPanel.setAttribute('aria-hidden', 'true');

    this.subPanels.forEach((panel) => {
      if (panel !== targetPanel) {
        panel.classList.remove('is-active');
        panel.setAttribute('aria-hidden', 'true');
      }
    });

    clearTimeout(this.subPanelTimer);
    this.subPanelTimer = setTimeout(() => {
      targetPanel.classList.add('is-active');
      targetPanel.setAttribute('aria-hidden', 'false');
    }, 150);
  }

  openExperience(expId, updateHistory = true) {
    if (this.heroVideo) {
      this.heroVideo.pause();
    }
    this.stage.loadExperience(expId);
    if (updateHistory) {
      this.router.navigateToExperience(expId);
    }
  }

  openExperienceDirect(expId) {
    this.body.classList.add('mode-selector');
    this.landingPanel.classList.add('is-exiting');
    this.landingPanel.classList.remove('is-active');
    this.selectorPanel.classList.add('is-active');
    this.stage.loadExperience(expId);
  }

  closeExperience() {
    this.stage.close();
    this.showSelector(true);
  }
}
