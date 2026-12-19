# Stage 1: build the executable jar with Maven.
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /workspace

# Resolve dependencies in their own layer so they are cached until pom.xml or the mirror
# settings change; maven-settings.xml routes Maven Central through the Aliyun mirror.
COPY pom.xml maven-settings.xml ./
RUN mvn -B -s maven-settings.xml dependency:go-offline

# Compile and package the application; tests are run separately (mvn test), not during image build.
COPY src ./src
RUN mvn -B -s maven-settings.xml -DskipTests package

# Stage 2: run the jar on a slim JRE image as a non-root user.
FROM eclipse-temurin:21-jre
WORKDIR /app

RUN useradd --system --create-home --uid 10001 appuser \
    && chown appuser:appuser /app
COPY --from=build /workspace/target/*.jar /app/app.jar

USER appuser
EXPOSE 8080

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
