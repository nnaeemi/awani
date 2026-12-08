// =============================================================================
// CONTENT RENDERER COMPONENT
// =============================================================================

import React from 'react';
import type { ContentComponent } from '@/types';
import {
  HeroSection,
  TextSection,
  ProductsSection,
  FAQSection,
  ContactFormSection,
  StorybookHero,
  TwoColumnSection,
  CollectionSection,
} from '@/components/ContentComponents';

interface ContentRendererProps {
  components: ContentComponent[];
}

export const ContentRenderer: React.FC<ContentRendererProps> = ({ components }) => {
  const renderComponent = (component: ContentComponent) => {
    const ComponentWrapper = ({ children }: { children: React.ReactNode }) => {
      const wrapperClasses = component.fullWidth ? 'full-width' : '';
      return (
        <div className={wrapperClasses}>
          {children}
        </div>
      );
    };

    let componentElement: React.ReactNode;
    
    switch (component.type) {
      case 'hero':
        componentElement = <HeroSection key={component.id} component={component} />;
        break;
      case 'text':
        componentElement = <TextSection key={component.id} component={component} />;
        break;
      case 'products':
        componentElement = <ProductsSection key={component.id} component={component} />;
        break;
      case 'collection':
        componentElement = <CollectionSection key={component.id} />;
        break;
      case 'faq':
        componentElement = <FAQSection key={component.id} component={component} />;
        break;
      case 'contact-form':
        componentElement = <ContactFormSection key={component.id} component={component} />;
        break;
      case 'storybook-hero':
        componentElement = <StorybookHero key={component.id} component={component} />;
        break;
      case 'two-column':
        componentElement = <TwoColumnSection key={component.id} component={component} />;
        break;
      default:
        // Unknown component type
        return null;
    }

    return (
      <ComponentWrapper key={component.id}>
        {componentElement}
      </ComponentWrapper>
    );
  };

  return (
    <div className="content-renderer">
      {components.map(renderComponent)}
    </div>
  );
};
