import { makeSecretProviderDefinitionRegistry } from "@combraton-base/secret-provider-core/shared/definition";
import * as OnePassword from "@combraton-base/secret-provider-onepassword/shared/definition";

export const builtInSecretProviderDefinitions = makeSecretProviderDefinitionRegistry([
  OnePassword.definition,
]);
