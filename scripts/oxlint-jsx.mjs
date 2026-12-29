export default {
  meta: {
    name: 'scy',
  },

  rules: {
    'prefer-jsx-ternary': {
      create(context) {
        return {
          JSXExpressionContainer(node) {
            if (node.parent.type === 'JSXAttribute') {
              return;
            }

            const { expression } = node;

            if (expression.type === 'LogicalExpression' && expression.operator === '&&') {
              context.report({
                node: expression,
                message: 'Use condition ? content : null for conditional rendering.',
              });
            }
          },
        };
      },
    },
  },
};
